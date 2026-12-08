# 実装予定の概要（実装済みを示すものではありません）
# ホームの公開作品・価格・作者表示名・残り時間を一覧表示する。
# 商品詳細・描画・認証・アカウント・検索への導線を用意する。
# 他人の下書き・非公開作品を表示しない。タグAND検索は検索機能と連携する。
# 詳細は「設計・要件/関数定義.md」と「設計・要件/仕様決定事項-2026-10-26.md」を参照。

from flask import render_template, request, session, redirect, url_for
from app.common import app, connect_sql, account_cursor

@app.route('/')
def index() :
    search_result = search()
    # Log inチェック
    user_id = session.get('user_id')
    if user_id :
        username = session.get('username')
        disp_name = session.get('disp_name')

        query = '''
        SELECT
            TIMEDIFF(auc.end_time, NOW()) AS remaining_time,
            bids.auction_id,
            art.image_path,
            art.title
        FROM bids
        JOIN auctions AS auc
            ON auc.id = bids.auction_id
        JOIN artworks AS art
            ON art.id = auc.artwork_id
        WHERE bids.bidder_id = %s
        '''

        params = (user_id,)
        conn = connect_sql()
        cursor= conn.cursor(dictionary=True)
        cursor.execute(query,params)
        user_bids = cursor.fetchall()
        cursor.close()
        conn.close()


        return render_template('index.html', search_result=search_result,log_in=True,username=username,disp_name=disp_name,user_bids=user_bids)
    return render_template('index.html',search_result=search_result,log_in=False)
def search() :
    # 検索機能
    search = request.args.get('search') #HTMLに検索バーに"search"のnameをつけてください

    query = '''
    SELECT 
        auc.id,
        art.title,
        usr.disp_name AS artist_name,
        auc.current_price,
        art.image_path,
        art.draw_time,
        auc.end_time,
        TIMEDIFF(auc.end_time, NOW()) AS remaining_time
    FROM artworks as art
    JOIN users as usr
        ON art.artist_id = usr.id
    JOIN auctions AS auc
        ON art.id = auc.artwork_id
    '''
    params = ()
    query += 'WHERE auc.end_time > NOW() '
    if search :
        query += 'AND \n(art.title LIKE %s OR usr.disp_name LIKE %s)\n'
        params = (f'%{search}%',f'%{search}%')

    query += ' ORDER BY end_time ASC'
    conn = connect_sql()
    cursor = conn.cursor(dictionary=True)
    cursor.execute(query, params)
    result = cursor.fetchall()
    cursor.close()
    conn.close()
    return result

# 追記（一覧・マイページ）: 元の検索・入札履歴SQLを保ち、画面に必要な補足データだけ別に取得する。

@app.template_global()
def visible_cards(rows):
    if not rows:
        return []
    user = session.get("user_id")
    category = request.args.get("category")
    tags = set(request.args.getlist("tag", type=int))
    ids = tuple(row["id"] for row in rows)
    marks = ",".join(["%s"] * len(ids))
    with account_cursor() as cur:
        cur.execute(f"""SELECT a.id, art.category, t.tag_id,
                    EXISTS(SELECT 1 FROM bookmarks b WHERE b.auction_id=a.id AND b.user_id=%s) AS favorite
                    FROM auctions a JOIN artworks art ON art.id=a.artwork_id
                    LEFT JOIN artwork_tags t ON t.artwork_id=art.id
                    WHERE a.status='active' AND a.id IN ({marks})""", (user, *ids))
        metadata = {}
        for item in cur.fetchall():
            info = metadata.setdefault(item["id"], (item["category"], item["favorite"], set()))     # pyright: ignore[reportArgumentType, reportCallIssue]
            info[2].add(item["tag_id"])                                                             # pyright: ignore[reportArgumentType, reportCallIssue]
    cards = []
    for row in rows:
        info = metadata.get(row["id"])
        if info and (not category or info[0] == category) and tags.issubset(info[2]):
            value = str(row["draw_time"])
            seconds = {"short": "30", "mid": "60", "long": "3600"}.get(value, value.removesuffix("s"))
            cards.append(dict(row, favorite=info[1], draw_time=seconds))
    return cards


@app.context_processor
def account_display_data():
    if request.endpoint != "index":
        return {}
    view = request.args.get("view")
    user = session.get("user_id")

    if not view:
        with account_cursor() as cur:
            cur.execute("SELECT id,name FROM tags ORDER BY name")
            return {"tags": cur.fetchall(), "selected_tags": set(request.args.getlist("tag", type=int))}
    
    if not user or view not in ("mypage", "bids", "favorites", "won", "wallet", "notifications", "profile"):
        return {}

    data = {"view": view}
    
    with account_cursor() as cur:
        if view in ("mypage", "wallet"):
            cur.execute("""SELECT u.point_balance,
                        (SELECT COUNT(*) FROM bookmarks WHERE user_id=u.id) AS favorites,
                        (SELECT COUNT(*) FROM auctions WHERE status='ended' AND winner_id=u.id) AS won
                        FROM users u WHERE id=%s""", (user,))
            data["account"] = cur.fetchone()                                                        # pyright: ignore[reportArgumentType, reportCallIssue]
        
        if view in ("mypage", "bids"):
            cur.execute("""SELECT DISTINCT a.id,a.status,a.winner_id FROM auctions a
                        JOIN bids b ON b.auction_id=a.id WHERE b.bidder_id=%s""", (user,))
            data["bid_outcomes"] = {r["id"]: r for r in cur.fetchall()}                             # pyright: ignore[reportArgumentType, reportCallIssue]
        
        if view in ("favorites", "won"):
            where = ("EXISTS(SELECT 1 FROM bookmarks b WHERE b.auction_id=a.id AND b.user_id=%s)"
                     if view == "favorites" else "a.status='ended' AND a.winner_id=%s")
            cur.execute("""SELECT a.id,art.title,art.image_path,u.disp_name AS artist_name,a.current_price
                        FROM auctions a JOIN artworks art ON art.id=a.artwork_id
                        JOIN users u ON u.id=art.artist_id WHERE """ + where + " ORDER BY a.end_time DESC,a.id DESC", (user,))
        data["gallery"] = cur.fetchall()                                                                # pyright: ignore[reportArgumentType, reportCallIssue]
        if view == "wallet":
            cur.execute("SELECT * FROM wallet_transactions WHERE user_id=%s ORDER BY id DESC", (user,))
            data["ledger"] = cur.fetchall()                                                         # pyright: ignore[reportArgumentType, reportCallIssue]
        if view == "notifications":
            cur.execute("SELECT * FROM notifications WHERE user_id=%s ORDER BY id DESC", (user,))
            data["notices"] = cur.fetchall()                                                        # pyright: ignore[reportArgumentType, reportCallIssue]
    return data


# 追記（通知一覧）: 表示時点までの本人宛の通知だけを既読にする。



@app.post("/notifications/read")
def read_notifications():
    user = session.get("user_id")
    if not user:
        return redirect(url_for("login_page"))
    with account_cursor() as cur:
        cur.execute("UPDATE notifications SET is_read=1 WHERE user_id=%s AND id<=%s",
                    (user, request.form.get("through", 0, type=int)))
    return redirect(url_for("index", view="notifications"))

# 追記（作品詳細と出品情報）: #21 の表示条件とタグ候補を元DBから読み取る。
# 担当者が作業中の入札・出品処理は呼び出さない。
@app.context_processor
def artwork_display_options():
    if request.endpoint == "complete":
        with account_cursor() as cur:
            cur.execute("SELECT id,name FROM tags ORDER BY name")
            return {"tags": cur.fetchall()}
    if request.endpoint == "item_detail":
        with account_cursor() as cur:
            cur.execute("""SELECT a.id AS auction_id, a.status AS auction_status, a.winner_id,
                               art.artist_id, ab.max_amount
                        FROM auctions a JOIN artworks art ON art.id=a.artwork_id
                        LEFT JOIN auto_bid_settings ab ON ab.auction_id=a.id
                            AND ab.user_id=%s AND ab.is_active
                        WHERE a.id=%s""", (session.get("user_id"), request.args.get("id", type=int)))
            return {"auction_info": cur.fetchone() or {}}
    return {}
