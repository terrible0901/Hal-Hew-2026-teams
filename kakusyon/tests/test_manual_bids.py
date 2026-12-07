"""専用MariaDBで実行: HEW_BID_TEST_PORTを設定し unittest discover を使う。

hew_bid_test_で始まる一時DBだけを作成・削除する。本番のhewは使用しない。
"""
import os
from pathlib import Path
import sys
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch

import mysql.connector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.common import app
from app.services import auction_service as service


@unittest.skipUnless(os.environ.get("HEW_BID_TEST_PORT"), "専用MariaDBのポートを設定してください")
class ManualBidTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.options = dict(host="127.0.0.1", port=int(os.environ["HEW_BID_TEST_PORT"]),
                           user="root", password=os.environ.get("HEW_BID_TEST_PASSWORD", ""))
        cls.database = "hew_bid_test_" + uuid.uuid4().hex
        schema = (Path(__file__).resolve().parents[2] / "DB-deploy/deploy.sql").read_text(encoding="utf-8")
        schema = schema.replace("CREATE DATABASE IF NOT EXISTS hew;", f"CREATE DATABASE {cls.database};")
        schema = schema.replace("USE hew;", f"USE {cls.database};")
        with mysql.connector.connect(**cls.options) as conn:
            with conn.cursor() as cur:
                # コメント内のセミコロンも避け、現行deploy.sqlをそのまま使う。
                sql = "\n".join(line.split("--")[0] for line in schema.splitlines())
                for statement in sql.split(";"):
                    if statement.strip():
                        cur.execute(statement)
        cls.connection_patch = patch.object(service, "connect_sql", cls.connect)
        cls.connection_patch.start()

    @classmethod
    def tearDownClass(cls):
        cls.connection_patch.stop()
        with mysql.connector.connect(**cls.options) as conn, conn.cursor() as cur:
            cur.execute(f"DROP DATABASE {cls.database}")

    @classmethod
    def connect(cls):
        return mysql.connector.connect(**cls.options, database=cls.database)

    def sql(self, query, params=()):
        with self.connect() as conn, conn.cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall() if cur.with_rows else []
            conn.commit()
            return rows

    def setUp(self):
        for table in ("wallet_transactions", "bids", "auctions", "artworks", "users"):
            self.sql(f"DELETE FROM {table}")
        for user in (1, 2, 3):
            self.sql("INSERT INTO users (id,username,disp_name,password_hash,point_balance) VALUES (%s,%s,'test','hash',1000)", (user, f"user{user}"))
        self.sql("INSERT INTO artworks (id,artist_id,title,category,image_path,draw_time) VALUES (1,1,'test','free','test.png','short')")
        self.sql("INSERT INTO auctions (id,artwork_id,start_price,current_price,end_time) VALUES (1,1,100,100,DATE_ADD(NOW(), INTERVAL 10 MINUTE))")

    def balances(self):
        return self.sql("SELECT id,point_balance FROM users ORDER BY id")

    def test_first_bid(self):
        result = service.place_bid(1, 2, 150, 100)
        self.assertEqual(result["consumed_points"], 150)
        self.assertEqual(self.balances(), [(1, 1000), (2, 850), (3, 1000)])
        self.assertEqual(self.sql("SELECT current_price FROM auctions"), [(150,)])
        self.assertEqual(self.sql("SELECT transaction_type,amount,balance_after FROM wallet_transactions"), [("bid", -150, 850)])

    def test_self_raise_and_refund_total_once(self):
        service.place_bid(1, 2, 150, 100)
        self.assertEqual(service.place_bid(1, 2, 200, 150)["consumed_points"], 50)
        service.place_bid(1, 3, 250, 200)
        self.assertEqual(self.balances(), [(1, 1000), (2, 1000), (3, 750)])
        self.assertEqual(self.sql("SELECT amount FROM wallet_transactions WHERE transaction_type='refund'"), [(200,)])
        service.place_bid(1, 2, 300, 250)
        self.assertEqual(self.balances(), [(1, 1000), (2, 700), (3, 1000)])

    def test_self_raise_uses_only_difference(self):
        service.place_bid(1, 2, 900, 100)
        self.assertEqual(service.place_bid(1, 2, 950, 900)["point_balance"], 50)

    def test_invalid_amounts_leave_no_writes(self):
        for value in (None, "", "1.5", "-1", "1e3", True, 0, 100, 2147483648):
            with self.subTest(value=value), self.assertRaises(service.BidError):
                service.place_bid(1, 2, value, 100)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(0,)])

    def test_self_bid_insufficient_balance_and_missing_snapshot(self):
        for user, amount, price in ((1, 150, 100), (2, 1001, 100), (2, 150, None)):
            with self.assertRaises(service.BidError):
                service.place_bid(1, user, amount, price)
        self.assertEqual(self.balances(), [(1, 1000), (2, 1000), (3, 1000)])

    def test_stale_and_replayed_requests(self):
        service.place_bid(1, 2, 150, 100)
        for user, amount in ((2, 150), (3, 200)):
            with self.assertRaises(service.BidError):
                service.place_bid(1, user, amount, 100)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM wallet_transactions"), [(1,)])

    def test_closed_expired_future_and_inactive(self):
        for update in ("status='ended'", "end_time=NOW()", "start_time=DATE_ADD(NOW(),INTERVAL 1 DAY)"):
            with self.subTest(update=update):
                self.sql("UPDATE auctions SET " + update)
                with self.assertRaises(service.BidError):
                    service.place_bid(1, 2, 150, 100)
                self.sql("UPDATE auctions SET status='active',start_time=NOW(),end_time=DATE_ADD(NOW(),INTERVAL 10 MINUTE)")
        self.sql("UPDATE users SET is_active=FALSE WHERE id=2")
        with self.assertRaises(service.BidError):
            service.place_bid(1, 2, 150, 100)

    def test_legacy_unfunded_bid_is_not_refunded(self):
        self.sql("INSERT INTO bids (auction_id,bidder_id,bid_amount) VALUES (1,2,100)")
        with self.assertRaises(service.BidError):
            service.place_bid(1, 3, 150, 100)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM wallet_transactions"), [(0,)])

    def test_failure_rolls_back_all_writes(self):
        service.place_bid(1, 2, 150, 100)
        original = service._record_bid_points
        def fail_after_refund(*args):
            original(*args)
            if args[4] == "refund":
                raise RuntimeError("injected failure")
        with patch.object(service, "_record_bid_points", side_effect=fail_after_refund):
            with self.assertRaises(RuntimeError):
                service.place_bid(1, 3, 200, 150)
        self.assertEqual(self.balances(), [(1, 1000), (2, 850), (3, 1000)])
        self.assertEqual(self.sql("SELECT current_price FROM auctions"), [(150,)])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(1,)])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM wallet_transactions"), [(1,)])

    def test_simultaneous_bids_accept_only_one(self):
        barrier = Barrier(2)
        def bid(user):
            barrier.wait()
            try:
                service.place_bid(1, user, 150, 100)
                return True
            except service.BidError:
                return False
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(bid, (2, 3))), [False, True])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(1,)])
        self.assertEqual(sum(balance for _, balance in self.balances()), 2850)

    def test_expiry_during_user_lock_wait(self):
        self.sql("UPDATE auctions SET end_time=DATE_ADD(SYSDATE(6),INTERVAL 1 SECOND)")
        with self.connect() as blocker, blocker.cursor() as cur:
            cur.execute("SELECT id FROM users WHERE id=2 FOR UPDATE")
            cur.fetchall()
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(service.place_bid, 1, 2, 150, 100)
                try:
                    time.sleep(1.3)
                finally:
                    blocker.commit()
                with self.assertRaises(service.BidError):
                    future.result(timeout=5)
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(0,)])

    def test_simultaneous_auctions_cannot_overspend_same_wallet(self):
        self.sql("INSERT INTO auctions (id,artwork_id,start_price,current_price,end_time) VALUES (2,1,100,100,DATE_ADD(NOW(),INTERVAL 10 MINUTE))")
        barrier = Barrier(2)
        def bid(auction):
            barrier.wait()
            try:
                service.place_bid(auction, 2, 700, 100)
                return True
            except service.BidError:
                return False
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(bid, (1, 2))), [False, True])
        self.assertEqual(self.balances(), [(1, 1000), (2, 300), (3, 1000)])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(1,)])

    def test_refund_overflow_leaves_existing_bid_unchanged(self):
        service.place_bid(1, 2, 150, 100)
        self.sql("UPDATE users SET point_balance=4294967295 WHERE id=2")
        with self.assertRaises(service.BidError):
            service.place_bid(1, 3, 200, 150)
        self.assertEqual(self.sql("SELECT current_price FROM auctions"), [(150,)])
        self.assertEqual(self.sql("SELECT COUNT(*) FROM bids"), [(1,)])

    def test_missing_auction_and_bidder(self):
        for auction, user in ((99, 2), (1, 99)):
            with self.assertRaises(service.BidError):
                service.place_bid(auction, user, 150, 100)

    def test_post_endpoint(self):
        with app.test_client() as client:
            with client.session_transaction() as session:
                session["user_id"] = 2
            response = client.post("/post_bid", data={"art_id": 1, "bid_amount": 150, "seen_price": 100})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["point_balance"], 850)
            self.assertEqual(client.post("/post_bid", data={"auction_id": 1, "bid_amount": 200, "seen_price": 100}).status_code, 409)


if __name__ == "__main__":
    unittest.main()
