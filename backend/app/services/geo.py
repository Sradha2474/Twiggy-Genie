"""Geographic distance, delivery ETA estimation, and open-hours helpers."""

import math
from dataclasses import dataclass
from datetime import time

# Default city-center coordinates used when creating eval users with only a city name.
CITY_CENTERS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
    "bhubaneswar": (20.2961, 85.8245),
}

EARTH_RADIUS_KM = 6371.0
DEFAULT_SPEED_KMPH = 22.0
DEFAULT_PICKUP_BUFFER_MIN = 4
MIN_TRAVEL_MINUTES = 5


@dataclass(frozen=True)
class DeliveryEstimate:
    """Server-computed delivery time breakdown."""

    distance_km: float
    prep_minutes: int
    travel_minutes: int
    eta_minutes: int


def get_city_center(city: str) -> tuple[float, float]:
    """Return default (lat, lng) for a supported city, falling back to Bengaluru."""
    return CITY_CENTERS.get(city.strip().lower(), CITY_CENTERS["bengaluru"])


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometers between two lat/lng coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(delta_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(EARTH_RADIUS_KM * c, 2)


def estimate_travel_minutes(
    distance_km: float,
    avg_speed_kmph: float = DEFAULT_SPEED_KMPH,
    buffer_minutes: int = DEFAULT_PICKUP_BUFFER_MIN,
) -> int:
    """Convert distance into realistic urban delivery travel minutes."""
    if distance_km <= 0:
        return MIN_TRAVEL_MINUTES
    raw_minutes = (distance_km / avg_speed_kmph) * 60
    return max(MIN_TRAVEL_MINUTES, math.ceil(raw_minutes) + buffer_minutes)


def estimate_delivery_eta(
    prep_minutes: int,
    restaurant_lat: float,
    restaurant_lng: float,
    user_lat: float,
    user_lng: float,
) -> DeliveryEstimate:
    """Compute total delivery ETA = prep_minutes + distance-based travel time."""
    distance_km = haversine_km(restaurant_lat, restaurant_lng, user_lat, user_lng)
    travel_minutes = estimate_travel_minutes(distance_km)
    return DeliveryEstimate(
        distance_km=distance_km,
        prep_minutes=prep_minutes,
        travel_minutes=travel_minutes,
        eta_minutes=prep_minutes + travel_minutes,
    )


def _parse_hhmm(value: str) -> time:
    hour_str, minute_str = value.strip().split(":")
    return time(hour=int(hour_str), minute=int(minute_str))


def is_within_open_hours(open_hours: str, current_time: time) -> bool:
    """Check whether current_time falls inside 'HH:MM-HH:MM' (handles overnight ranges)."""
    try:
        start_raw, end_raw = open_hours.split("-", maxsplit=1)
        start = _parse_hhmm(start_raw)
        end = _parse_hhmm(end_raw)
    except ValueError:
        return False

    if start <= end:
        return start <= current_time < end
    # Overnight schedule (e.g., 18:00-02:00): open late evening OR early morning.
    return current_time >= start or current_time < end
