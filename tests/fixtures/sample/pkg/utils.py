def clean(s):
    return s.strip()


def parse_date(s):
    return clean(s)


class DateHelper:
    def norm(self, s):
        return parse_date(s)

    def fmt(self, s):
        return self.norm(s)
