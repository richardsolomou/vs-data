"""The published profile schema alone refuses a unit profile that lists one flying base twice in alternatives.

A flying base may carry VS Data's own `diameter`, so `uniqueItems` lets `{"flyingBase": "small"}` and
`{"flyingBase": "small", "diameter": 32}` through together. A reader that validates records with the schema file and not
with `validateProfiles` must refuse them as VS Data does. Each case validates a whole unit profile record's `data` at
the schema's `unit-profile` entry, as `validateProfiles` does. Run with
`python3 -m unittest discover -s test -p '*_test.py'`.
"""

import copy
import json
import pathlib
import unittest

from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = ROOT / "src/datasheet-profiles/profiles.v1.schema.json"
RECORD = ROOT / "fixtures/datasheet-profiles/1.1/records/profiles/unit-profile.flame-wardens.warden-leader.json"


class FlyingBaseAlternativesTest(unittest.TestCase):
    def setUp(self):
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        # The published file as it stands, entered at the unit-profile kind.
        self.validator = Draft202012Validator({**schema, "$ref": "#/$defs/unit-profile"})
        self.record = json.loads(RECORD.read_text(encoding="utf-8"))

    def sized(self, base_size):
        data = copy.deepcopy(self.record["data"])
        data["baseSize"] = base_size
        return self.validator.is_valid(data)

    def test_accepts_the_record_and_distinct_flying_bases(self):
        self.assertTrue(self.validator.is_valid(self.record["data"]))
        self.assertTrue(self.sized({"flyingBase": "large", "diameter": 60}))
        self.assertTrue(self.sized({"alternatives": [{"diameter": 32}, {"flyingBase": "small"}]}))
        self.assertTrue(self.sized({"alternatives": [{"flyingBase": "small", "diameter": 32}, {"flyingBase": "large", "diameter": 60}]}))

    def test_refuses_one_flying_base_twice(self):
        self.assertFalse(self.sized({"alternatives": [{"flyingBase": "small"}, {"flyingBase": "small", "diameter": 32}]}))
        self.assertFalse(self.sized({"alternatives": [{"flyingBase": "large", "diameter": 60}, {"diameter": 40}, {"flyingBase": "large"}]}))


if __name__ == "__main__":
    unittest.main()
