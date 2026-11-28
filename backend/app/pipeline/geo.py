"""Single source of truth for geo maths.

The FastAPI app and the Condense transform containers must agree on corridor
projection, otherwise an alert lands on the wrong trip. Rather than keeping two
implementations in step, the backend imports the transform's module directly.
"""
from __future__ import annotations

import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[3]
_PATH = _ROOT / "pipeline" / "transforms" / "safar_corridor"
if str(_PATH) not in sys.path:
    sys.path.insert(0, str(_PATH))

from geoutils import (  # noqa: E402,F401
    cell_id,
    haversine_km,
    interpolate_along,
    point_to_segment_km,
    project_on_corridor,
)
