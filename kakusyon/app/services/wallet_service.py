from flask import session

from app.common import connect_sql

def sign_up_gift() :
    user_id = session.get('user_id')
    amount = 1000
    point_charge(user_id,amount)

def point_charge(user_id,amount):
    conn = connect_sql()
    cursor = conn.cursor()

    cursor.execute('SELECT point_balance FROM users WHERE id = %s',(user_id,))
    row = cursor.fetchone()

    if row is None:
        print("User not found")
    else:
        current_balance = row[0]   # pyright: ignore[reportArgumentType]
        new_balance = current_balance + amount
        
        cursor.execute(('''
        INSERT INTO wallet_transactions
        (user_id,transaction_type,amount,balance_after)
        VALUES (%s,%s,%s,%s)
        '''),(user_id,'charge',amount,new_balance))

        cursor.execute(('''
        UPDATE users SET point_balance = %s WHERE id = %s
        '''),(new_balance,user_id))

    conn.commit()
    cursor.close()
    conn.close()