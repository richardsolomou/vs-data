"""Python's jsonschema reads the roster option's slotLabel as Ajv does.

Python's `\\s` leaves out U+FEFF and its `$` matches before a final newline, so a pattern that only Ajv was tested
against let a reader in Python accept labels Ajv refuses. Run with `python3 -m unittest discover -s test -p '*_test.py'`.
"""

import json
import pathlib
import unittest

from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = ROOT / "src/roster-definitions/definitions.v2.schema.json"
OPTION = ROOT / "fixtures/roster-definitions/1.2/records/rosters/roster-option.ember-host.flame-wardens.cannon.json"


class SlotLabelTest(unittest.TestCase):
    def setUp(self):
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        self.validator = Draft202012Validator(schema["$defs"]["roster-option"]["properties"]["slotLabel"])

    def test_accepts_a_trimmed_line(self):
        for label in ["Sponsons", "Hull weapon", "x", "a\tb"]:
            self.assertTrue(self.validator.is_valid(label), repr(label))

    def test_refuses_a_bom_prefixed_label(self):
        self.assertFalse(self.validator.is_valid("﻿Sponsons"))

    def test_refuses_a_final_newline(self):
        self.assertFalse(self.validator.is_valid("Sponsons\n"))


if __name__ == "__main__":
    unittest.main()
