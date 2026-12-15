# 実装予定の概要（実装済みを示すものではありません）
# 出品・手動／自動入札・高値更新時返還・落札確定を実装する。
# ロック後の期限・自己入札禁止・価格・残高を検証し、履歴と状態を同一トランザクションで更新する。
# 最小上乗せ1pt、最高入札者自身は差額消費。自動入札の残高不足は停止・本人通知とする。
# 落札確定で出品者へ全額加算（手数料なし）。重複処理・二重引落しを防ぐ。
# 競売は5・10・15・20分で、イベント終了まで時間を確保できない出品を拒否する。
# 詳細は「設計・要件/関数定義.md」と「設計・要件/仕様決定事項-2026-10-26.md」を参照。

# 追記：手動入札だけを実装。自動入札・落札確定・ボーナスはここでは扱わない。
import re

from app.common import connect_sql


MAX_BID = 2147483647  # wallet_transactions.amount は符号付きINT
MAX_BALANCE = 4294967295


class BidError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _integer(value, name, minimum=0, maximum=MAX_BID):
    if isinstance(value, bool) or not re.fullmatch(r"[0-9]{1,20}", str(value)):
        raise BidError(f"{name}は整数で指定してください。")
    number = int(value)
    if not minimum <= number <= maximum:
        raise BidError(f"{name}が指定可能な範囲を超えています。")
    return number


def place_bid(auction_id, bidder_id, bid_amount, seen_price):
    """競売→ユーザーID昇順でロックし、入札・残高・履歴を一括確定する。

    art_idという既存フォーム名もルートで受けるが、値は作品IDではなく競売ID。
    seen_priceは確認時の価格。再送時には価格が変わるので二重消費しない。
    """
    auction_id = _integer(auction_id, "競売ID", 1, 18446744073709551615)
    bidder_id = _integer(bidder_id, "ユーザーID", 1, 18446744073709551615)
    amount = _integer(bid_amount, "入札額", 1)
    expected = _integer(seen_price, "確認時の価格")
    conn = connect_sql()
    cursor = None
    try:
        conn.start_transaction(isolation_level="READ COMMITTED")
        cursor = conn.cursor(dictionary=True)
        cursor.execute("SELECT * FROM auctions WHERE id=%s FOR UPDATE", (auction_id,))
        auction = cursor.fetchone()
        if not auction:
            raise BidError("競売が見つかりません。", 404)
        cursor.execute("SELECT artist_id FROM artworks WHERE id=%s", (auction["artwork_id"],))
        artwork = cursor.fetchone()
        if not artwork or artwork["artist_id"] == bidder_id:
            raise BidError("自分の作品には入札できません。", 403)
        if auction["status"] != "active":
            raise BidError("この競売は入札を受け付けていません。", 409)
        if auction["current_price"] != expected:
            raise BidError("価格が変わりました。最新の価格を確認して再度入札してください。", 409)
        if amount <= auction["current_price"]:
            raise BidError("現在価格より1pt以上高い金額を指定してください。")

        cursor.execute("""SELECT id,bidder_id,bid_amount FROM bids
                          WHERE auction_id=%s AND bid_status='accepted'
                          ORDER BY bid_amount DESC,id ASC LIMIT 1""", (auction_id,))
        previous = cursor.fetchone()
        previous_user = previous["bidder_id"] if previous else None
        user_ids = sorted({bidder_id} | ({previous_user} if previous else set()))
        users = {}
        for user_id in user_ids:
            cursor.execute("SELECT id,point_balance,is_active FROM users WHERE id=%s FOR UPDATE", (user_id,))
            user = cursor.fetchone()
            if not user:
                raise BidError("ユーザーが見つかりません。", 409)
            users[user_id] = user
        if not users[bidder_id]["is_active"]:
            raise BidError("このアカウントでは入札できません。", 403)

        # ユーザーロック待ちも含め、取得完了後のDB時刻で締切判定する。
        cursor.execute("SELECT SYSDATE(6) AS now")
        now = cursor.fetchone()["now"]
        if now < auction["start_time"] or now >= auction["end_time"]:
            raise BidError("この競売の受付時間外です。", 409)

        # 未消費の旧入札を誤って返還しない。旧データが不整合なら更新せず停止。
        held = {}
        for user_id in user_ids:
            cursor.execute("""SELECT COALESCE(SUM(amount),0) AS net FROM wallet_transactions
                              WHERE user_id=%s AND related_auction_id=%s
                              AND transaction_type IN ('bid','refund')""", (user_id, auction_id))
            held[user_id] = -int(cursor.fetchone()["net"])
        for user_id in user_ids:
            required_hold = auction["current_price"] if user_id == previous_user else 0
            if held[user_id] != required_hold:
                raise BidError("入札とポイント履歴が一致しません。管理者に確認してください。", 409)
        if previous and previous["bid_amount"] != auction["current_price"]:
            raise BidError("現在価格と入札履歴が一致しません。管理者に確認してください。", 409)

        debit = amount - held[bidder_id]
        if users[bidder_id]["point_balance"] < debit:
            raise BidError("ポイント残高が不足しています。", 409)
        if previous and previous_user != bidder_id:
            if users[previous_user]["point_balance"] + held[previous_user] > MAX_BALANCE:
                raise BidError("返還先の残高上限を超えるため入札できません。", 409)

        cursor.execute("""INSERT INTO bids (auction_id,bidder_id,bid_amount,is_auto_bid,bid_status)
                          VALUES (%s,%s,%s,FALSE,'accepted')""", (auction_id, bidder_id, amount))
        bid_id = cursor.lastrowid
        balance = users[bidder_id]["point_balance"] - debit
        _record_bid_points(cursor, bidder_id, auction_id, bid_id, "bid", -debit, balance)
        if previous and previous_user != bidder_id:
            refund = held[previous_user]
            _record_bid_points(cursor, previous_user, auction_id, previous["id"], "refund",
                               refund, users[previous_user]["point_balance"] + refund)
        cursor.execute("UPDATE auctions SET current_price=%s, winner_id=%s,winner_bid_id=%s WHERE id=%s", (amount, bidder_id, bid_id, auction_id))
        conn.commit()
        return {"bid_id": bid_id, "auction_id": auction_id, "current_price": amount,
                "consumed_points": debit, "point_balance": balance}
    except Exception:
        conn.rollback()
        raise
    finally:
        if cursor is not None:
            cursor.close()
        conn.close()


def _record_bid_points(cursor, user_id, auction_id, bid_id, kind, amount, balance):
    """呼び出し元のトランザクションを使い、ここではcommitしない。"""
    cursor.execute("UPDATE users SET point_balance=%s WHERE id=%s", (balance, user_id))
    cursor.execute("""INSERT INTO wallet_transactions
                      (user_id,transaction_type,amount,balance_after,related_auction_id,related_bid_id)
                      VALUES (%s,%s,%s,%s,%s,%s)""",
                   (user_id, kind, amount, balance, auction_id, bid_id))

