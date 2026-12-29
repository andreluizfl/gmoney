from decimal import Decimal
from unittest import mock

from django.test import SimpleTestCase

from localization.units import SpecValueError, convert_many, parse_values
from localization.units.registry import (
    display_unit_for,
    measurement_system,
    normalize_unit,
    region_currency,
)

RATES = {
    "base": "USD",
    "rates": {"USD": 1.0, "BRL": 5.0, "EUR": 0.5},
    "date": "Wed, 23 Dec 2026 00:02:31 +0000",
    "source": "open.er-api.com",
    "stale": False,
}


class NormalizeUnitTests(SimpleTestCase):

    def test_portuguese_aliases(self):
        self.assertEqual(normalize_unit("litros"), "liter")
        self.assertEqual(normalize_unit("polegada"), "inch")
        self.assertEqual(normalize_unit("kg"), "kilogram")
        self.assertEqual(normalize_unit("°C"), "celsius")

    def test_currencies(self):
        self.assertEqual(normalize_unit("R$"), "BRL")
        self.assertEqual(normalize_unit("real"), "BRL")
        self.assertEqual(normalize_unit("eur"), "EUR")
        self.assertEqual(normalize_unit("dólar"), "USD")

    def test_unknown(self):
        self.assertIsNone(normalize_unit("banana"))
        self.assertEqual(normalize_unit(""), "")


class CountryProfileTests(SimpleTestCase):

    def test_measurement_system(self):
        self.assertEqual(measurement_system("BR"), "metric")
        self.assertEqual(measurement_system("US"), "US")
        self.assertEqual(measurement_system("GB"), "UK")
        # Temperature: CLDR override (Puerto Rico uses °F despite not being US)
        self.assertEqual(measurement_system("PR", "temperature"), "US")
        self.assertEqual(measurement_system("LR", "temperature"), "metric")

    def test_country_currency(self):
        self.assertEqual(region_currency("BR"), "BRL")
        self.assertEqual(region_currency("US"), "USD")
        self.assertEqual(region_currency("GB"), "GBP")

    def test_display_unit_per_country(self):
        self.assertEqual(display_unit_for("liter", "BR"), "liter")
        self.assertEqual(display_unit_for("liter", "US"), "gallon")
        self.assertEqual(display_unit_for("liter", "GB"), "gallon_imperial")
        self.assertEqual(display_unit_for("centimeter", "US"), "inch")
        self.assertEqual(display_unit_for("meter", "US"), "yard")
        self.assertEqual(display_unit_for("kilogram", "US"), "pound")
        self.assertEqual(display_unit_for("celsius", "US"), "fahrenheit")
        self.assertEqual(display_unit_for("celsius", "GB"), "celsius")
        self.assertEqual(display_unit_for("inch", "BR"), "centimeter")
        self.assertEqual(display_unit_for("gallon", "GB"), "gallon_imperial")

    def test_display_currency_per_country(self):
        self.assertEqual(display_unit_for("BRL", "BR"), "BRL")
        self.assertEqual(display_unit_for("BRL", "US"), "USD")


class ParseValuesTests(SimpleTestCase):

    def test_single_number(self):
        self.assertEqual(parse_values("400"), [Decimal("400")])

    def test_decimal_comma(self):
        self.assertEqual(parse_values("1,5"), [Decimal("1.5")])

    def test_thousand_and_decimal(self):
        self.assertEqual(parse_values("1.234,50"), [Decimal("1234.50")])

    def test_dimensions_with_x(self):
        self.assertEqual(
            parse_values("55 x 70 x 180"),
            [Decimal("55"), Decimal("70"), Decimal("180")],
        )

    def test_dimensions_without_spaces(self):
        self.assertEqual(
            parse_values("55x70x180"),
            [Decimal("55"), Decimal("70"), Decimal("180")],
        )

    def test_annotation_in_parentheses(self):
        self.assertEqual(
            parse_values("55 x 70 x 180 (L x P x A)"),
            [Decimal("55"), Decimal("70"), Decimal("180")],
        )

    def test_empty(self):
        self.assertEqual(parse_values(""), [])

    def test_non_numeric_text(self):
        with self.assertRaises(SpecValueError):
            parse_values("muito grande")

    def test_unit_in_text_is_rejected(self):
        with self.assertRaises(SpecValueError):
            parse_values("400 L")


class ConvertMeasureTests(SimpleTestCase):

    def test_liters_in_brazil_and_gallons_in_usa(self):
        br = convert_many([400], "liter", "BR")
        us = convert_many([400], "liter", "US")
        self.assertEqual(br["text"], "400 L")
        self.assertEqual(us["text"], "105.67 gal")
        self.assertEqual(us["unit"], "gallon")
        self.assertTrue(us["converted"])
        self.assertFalse(br["converted"])

    def test_centimeters_in_inches(self):
        us = convert_many([55, 70, 180], "centimeter", "US")
        self.assertEqual(us["text"], "21.65 x 27.56 x 70.87 in")

    def test_meters_in_yards(self):
        self.assertEqual(convert_many([2], "meter", "US")["text"], "2.19 yd")

    def test_kilograms_in_pounds(self):
        self.assertEqual(convert_many([10], "kilogram", "US")["text"], "22.05 lb")

    def test_celsius_in_fahrenheit(self):
        self.assertEqual(convert_many([5], "celsius", "US")["text"], "41 °F")

    def test_inch_to_centimeter_in_brazil(self):
        self.assertEqual(convert_many([32], "inch", "BR")["text"], "81.28 cm")

    def test_liter_in_united_kingdom_uses_imperial_gallon(self):
        out = convert_many([10], "liter", "GB")
        self.assertEqual(out["unit"], "gallon_imperial")

    def test_metric_country_keeps_unit(self):
        out = convert_many([400], "liter", "AR")
        self.assertEqual(out["text"], "400 L")
        self.assertFalse(out["converted"])

    def test_label_unit_does_not_convert(self):
        out = convert_many([128], "gb", "US")
        self.assertEqual(out["text"], "128 GB")
        self.assertEqual(out["values"], [128.0])


class ConvertCurrencyTests(SimpleTestCase):

    @mock.patch("localization.units.rates.get_rates", return_value=RATES)
    def test_brl_to_usd_uses_daily_rate(self, _rates):
        out = convert_many([1234.50], "BRL", "US")
        self.assertEqual(out["text"], "$246.90")
        self.assertEqual(out["unit"], "USD")
        self.assertAlmostEqual(out["rate"]["rate"], 0.2)
        self.assertTrue(out["converted"])
        self.assertTrue(out["available"])

    def test_brl_stays_brl_in_brazil(self):
        out = convert_many([1234.50], "BRL", "BR")
        self.assertEqual(out["text"], "R$ 1.234,50")
        self.assertFalse(out["converted"])

    @mock.patch("localization.units.rates.get_rates", return_value=None)
    def test_without_rate_keeps_original_currency(self, _rates):
        out = convert_many([1234.50], "BRL", "US")
        self.assertFalse(out["available"])
        self.assertFalse(out["converted"])
        self.assertIn("1,234.50", out["text"])