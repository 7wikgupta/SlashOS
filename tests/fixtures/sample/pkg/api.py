import pkg.utils as u
from pkg.utils import parse_date
from .utils import clean as scrub


def handle(req):
    d = parse_date(req)
    u.clean(req)
    scrub(req)
    getattr(req, "method")()
    return d


def render(req, helper):
    return helper.fmt(req)
