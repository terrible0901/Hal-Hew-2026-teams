# 実装予定の概要（実装済みを示すものではありません）
# ユーザー名とパスワードによる登録・ログイン・ログアウトを受け付ける。メールは一切使用しない。
# ユーザー名重複・入力検証、パスワード照合、ログイン状態、本人の表示名変更を扱う。
# 復旧コードでの再設定と、現在のパスワード確認付きコード再発行を提供する。
# コードはハッシュ保存し、使用・再発行時に旧コードを無効化する。イベント終了後は新規登録不可。
# 詳細は「設計・要件/関数定義.md」と「設計・要件/仕様決定事項-2026-10-26.md」を参照。

from flask import flash, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from app.common import app,connect_sql
from app.services.wallet_service import sign_up_gift

@app.route('/sign_up', methods=['POST']) #signup
def sign_up() :
    # email = request.args.get('email') #いる？要らない？
    password = request.form.get('password')
    confirmation = request.form.get('confirmation')
    # ユーザー名とディスプレイ名追加
    username = request.form.get('username')
    disp_name = request.form.get('display_name')

    username_double = username_check(username)
    if username_double :
        flash("Username already taken.","error")
        return redirect(url_for("index") + "#signup") #expect bug
    
    if not disp_name :
        disp_name = username
    
    if not password :
        flash("Please fill in the password.", "error")
        return redirect(url_for("index") + "#signup") #expect bug
    elif password != confirmation :
        flash("Passwords do not match. Please try again.", "error")
        return redirect(url_for("index") + "#signup") #expect bug

    hashed_password = generate_password_hash(password)
    conn = connect_sql()
    cursor = conn.cursor()
    query = "INSERT INTO users (username, disp_name, password_hash) VALUES (%s,%s,%s)"
    params = ((username,disp_name,hashed_password))
    cursor.execute(query,params)
    conn.commit()
    user_id = cursor.lastrowid
    
    session['user_id'] = user_id
    session['username'] = username
    session['disp_name'] = disp_name

    cursor.close()
    conn.close()

    sign_up_gift() # 今回新登録するとすぐギフトもらえます。

    flash("Account created successfully!", "success")

    return redirect(url_for("index"))

def username_check(username) :
    conn = connect_sql()
    cursor = conn.cursor()
    query = "SELECT username FROM users where username = %s"
    params = (username,)
    cursor.execute(query,params)
    result = cursor.fetchone()
    cursor.close()
    conn.close()
    value = False
    if result :
        value = True
    return value

@app.route('/log_in', methods=['POST'])
def log_in() :
    username = request.form.get('username')
    password = request.form.get('password')

    conn = connect_sql()
    cursor = conn.cursor()
    query = 'SELECT id, username, disp_name, password_hash FROM users WHERE username = %s'
    cursor.execute(query,(username,))
    result = cursor.fetchone()
    cursor.close()
    conn.close()

    if (not result) or (not check_password_hash(result[3], password)) :  # pyright: ignore[reportArgumentType]
        flash("Invalid username or Password", "error")
        return redirect(url_for("index") + "#login") 

    session['user_id'] = result[0]  # pyright: ignore[reportArgumentType]
    session['username'] = result[1]  # pyright: ignore[reportArgumentType]
    session['disp_name'] = result[2]  # pyright: ignore[reportArgumentType]

    flash("Log in success!", "success")
    
    return redirect(url_for("index"))

@app.route('/login_page')
def login_page():
    return render_template('login.html')

@app.route('/signup_page')
def signup_page():
    return render_template('signup.html')
        


# 追記（マイページ）: 元の登録・ログイン処理とは独立して、表示名の更新とログアウトを受け付ける。
from app.common import account_cursor


@app.post("/profile")
def profile():
    user = session.get("user_id")
    if not user:
        return redirect(url_for("login_page"))
    name = request.form.get("display_name", "").strip()
    if 1 <= len(name) <= 50:
        with account_cursor() as cur:
            cur.execute("UPDATE users SET disp_name=%s WHERE id=%s", (name, user))
        session["disp_name"] = name
        flash("表示名を変更しました。", "success")
    else:
        flash("表示名は1〜50文字で入力してください。", "error")
    return redirect(url_for("index", view="profile"))


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("index"))

# 追記（ゲストの閲覧制限）: URLの直接入力やセッション切れでも、描画・更新処理を
# 実行する前にログインを案内する。ログイン後に入札や出品を自動再送しない。
@app.before_request
def require_member_for_private_actions():
    if session.get("user_id"):
        return
    if request.endpoint == "index":
        view = request.args.get("view")
        if view in {"mypage", "bids", "wallet", "profile", "notifications", "favorites", "won"}:
            return redirect(url_for("index", login="required", account=view), code=303)
    elif request.endpoint in {"setup", "canvas", "complete"}:
        return redirect(url_for("index", login="required", draw="complete" if request.endpoint == "complete" else "setup"), code=303)
    elif request.endpoint in {
        "upload_image", "post_art", "post_bid", "favorite", "remove_favorite",
        "profile", "read_notifications",
    }:
        return redirect(url_for("index", login="required"), code=303)
