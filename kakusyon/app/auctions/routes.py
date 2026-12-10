# 実装予定の概要（実装済みを示すものではありません）
# 商品詳細・現在価格・終了日時・入札履歴を表示し、同じ画面内で入札を受け付ける。
# 手動入札の確認・確定、自動入札の上限設定・変更・停止、本人の条件付き出品取消を扱う。
# 価格変動時は再確認、期限到達時は終了・結果確定待ちを表示する。
# 残高・ロック・返還・落札確定の具体的な処理は競売／取消サービスへ委ねる。
# 詳細は「設計・要件/関数定義.md」と「設計・要件/仕様決定事項-2026-10-26.md」を参照。

from flask import jsonify, redirect, render_template, request, session, url_for, abort

from app.common import app,connect_sql, account_cursor
from app.services.auction_service import BidError, place_bid
from mysql.connector import Error as DatabaseError


@app.route('/item_detail')
def item_detail():
    auc_id = request.args.get('id')
    query = '''
    SELECT
        art.id,
        art.category,
        art.title,
        usr.disp_name,
        art.created_at,
        auc.current_price,
        art.image_path,
        art.description,
        TIMEDIFF(auc.end_time,NOW()) AS remaining_time
    FROM artworks as art
    JOIN users as usr
        ON art.artist_id = usr.id
    JOIN auctions as auc
        ON art.id = auc.artwork_id
    
    WHERE auc.id = %s
    '''

    params = (auc_id,)
    with account_cursor() as cursor:
        cursor.execute(query,params)
        result = cursor.fetchone()
        if not result:
            abort(404)
    return render_template('auction_detail.html', result=result)


@app.route('/post_bid', methods=['POST'])
def post_bid():
    # 追記：従来の単純INSERTを、ポイント処理を含むサービスへ接続する。
    user_id = session.get('user_id')
    if not user_id:
        return jsonify(error="ログインしてください。"), 401
    try:
        result = place_bid(
            request.form.get('auction_id') or request.form.get('art_id'),
            user_id, request.form.get('bid_amount'), request.form.get('seen_price'),
        )
    except BidError as exc:
        return jsonify(error=str(exc)), exc.status
    except DatabaseError as exc:
        if exc.errno in (1205, 1213):
            return jsonify(error="入札が混み合っています。最新価格を確認して再試行してください。"), 409
        app.logger.exception("手動入札のDB処理に失敗しました")
        return jsonify(error="入札を処理できませんでした。"), 500
    return jsonify(ok=True, **result)

# 追記（作品詳細）: 再読み込みせず価格・残り時間・確定済みの結果を表示するための参照専用API。
# 元の入札・精算処理には介入せず、DBに記録された状態を返す。

@app.get("/auction/<int:auction>/state")
def auction_state(auction):
    with account_cursor() as cur:
        cur.execute("""SELECT current_price,status,winner_id,TIMESTAMPDIFF(SECOND,NOW(),end_time) AS remaining
                    FROM auctions WHERE id=%s""", (auction,))
        row = cur.fetchone()
    if not row:
        abort(404)
    # if row['remaining'] == 0:
    #     auction_end()
    return jsonify(row)

# def auction_end():
