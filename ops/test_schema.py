import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.db import schema


class Database(unittest.TestCase):
    def test_migration_and_round_trip(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(
            schema, 'DB_PATH', Path(directory) / 'synthetic.db'
        ):
            schema.init_db_sync()
            schema.insert_expense('fixture', 1.25)
            schema.init_db_sync()
            self.assertEqual([row['amount'] for row in schema.get_expenses()], [1.25])
