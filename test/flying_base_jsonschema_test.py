"""The bundled profile schema alone refuses alternatives that list one flying base twice.

A flying base may carry VS Data's own `diameter`, so `uniqueItems` lets `{"flyingBase": "small"}` and
`{"flyingBase": "small", "diameter": 32}` through together. A reader that validates with the schema and not with
`validateProfiles` must refuse them as VS Data does. Run with `python3 -m unittest discover -s test -p '*_test.py'`.
"""

import json
import pathlib
import unittest

from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = ROOT / "src/datasheet-profiles/profiles.v1.schema.json"


class FlyingBaseAlternativesTest(unittest.TestCase):
    def setUp(self):
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        self.validator = Draft202012Validator({"$defs": schema["$defs"], "$ref": "#/$defs/base-choice"})

    def alternatives(self, *bases):
        return self.validator.is_valid({"alternatives": list(bases)})

    def test_accepts_distinct_flying_bases(self):
        self.assertTrue(self.alternatives({"diameter": 32}, {"flyingBase": "small"}))
        self.assertTrue(self.alternatives({"flyingBase": "small", "diameter": 32}, {"flyingBase": "large", "diameter": 60}))

    def test_refuses_one_flying_base_twice(self):
        self.assertFalse(self.alternatives({"flyingBase": "small"}, {"flyingBase": "small", "diameter": 32}))
        self.assertFalse(self.alternatives({"flyingBase": "large", "diameter": 60}, {"diameter": 40}, {"flyingBase": "large"}))


if __name__ == "__main__":
    unittest.main()
