package core

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	dateFmt     = "2006-01-02"
	timeFmt     = "15:04"
	dateTimeFmt = "2006-01-02T15:04"
)

type Due struct {
	Date string `json:"date"`
	Time string `json:"time"`
	Text string `json:"text"`
	Rule *Rule  `json:"rule"`
}

type Rule struct {
	Kind     string   `json:"kind"`
	N        int      `json:"n"`
	Strict   bool     `json:"strict"`
	Weekdays []int    `json:"weekdays"`
	Days     []int    `json:"days"`
	Dates    []string `json:"dates"`
	Anchor   int      `json:"anchor"`
	Every    int      `json:"every"`
	Until    string   `json:"until"`
}

type Parser struct {
	Now time.Time
	DMY bool
}

const (
	pMonth = `(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`
	pWday  = `(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)`
	pNth   = `\d{1,2}(?:st|nd|rd|th)`
	pUnit  = `(?:day|week|month|year|quarter|hour|hr|minute|min|workday|weekday)s?`
	pClock = `(?:(?:at\s+)?(?:\d{1,2}(?::\d{2})?\s?(?:am|pm)|\d{1,2}:\d{2}|noon|midnight)|at\s+\d{1,2})`
	pPart  = `(?:(?:in\s+the\s+)?(?:morning|afternoon|evening|night))`
	pTime  = `(?:` + pClock + `|` + pPart + `)`
	pMD    = `(?:` + pMonth + `\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?` + pMonth + `)`
	pDate  = `(?:today|tod|tomorrow|tom|tmrw?|yesterday|tonight|(?:this|next)\s+weekend|next\s+(?:week|month|year)|(?:next\s+|this\s+)?` + pWday +
		`|in\s+(?:\d+|an?)\s+` + pUnit + `|` + pMD + `(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}(?:/(?:\d{4}|\d{2}))?|` + pNth + `|end\s+of\s+(?:the\s+)?month|eom)`
	pSep   = `(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*)`
	pOrd   = `(?:first|second|third|fourth|last|` + pNth + `)`
	pBound = `(?:(?:starting|from)\s+(?:on\s+|at\s+)?(?:` + pDate + `|` + pClock + `)|(?:until|till|ending)\s+(?:on\s+)?` + pDate + `|for\s+\d+\s+(?:day|week|month|year)s?)`
	pWdays = pWday + `s?(?:` + pSep + pWday + `s?)*`
	pDays  = `\d{1,2}(?:st|nd|rd|th)?(?:` + pSep + `\d{1,2}(?:st|nd|rd|th)?)*`
	pSpec  = `(?:(?:(?:other|\d+)\s+)?weeks?\s+on\s+` + pWdays +
		`|(?:(?:other|\d+)\s+)?months?\s+on\s+(?:the\s+|day\s+)?(?:` + pOrd + `\s+(?:` + pWday + `|workday|day)|` + pDays + `)` +
		`|(?:(?:other|\d+)\s+)?weekends?` +
		`|other\s+(?:` + pUnit + `|` + pWdays + `)|\d+\s+(?:` + pUnit + `|` + pWday + `s?)` +
		`|` + pOrd + `\s+(?:week|month|year)|` + pOrd + `\s+(?:` + pWday + `|workday|day)(?:\s+of\s+(?:the\s+|every\s+|each\s+)?month)?` +
		`|` + pWdays + `|` + pMD + `(?:` + pSep + pMD + `)*` +
		`|` + pDays + `|` + pUnit + `|morning|afternoon|evening|night)`
	pEvery = `(?:(every!?)\s+(` + pSpec + `)|(daily|weekly|monthly|yearly|annually|quarterly)|(after)\s+(\d+\s+` + pUnit + `))(?:\s+(` + pTime + `))?((?:\s+` + pBound + `)*)(?:\s+(` + pTime + `))?`
	pTo    = `(?:\s*(?:-|to)\s*(` + pClock + `))?`
	pAbs   = `((?:(?:on|by)\s+)?(?:the\s+)?)(?:(` + pDate + `)(?:,?\s+(` + pTime + `)` + pTo + `)?|(` + pClock + `)` + pTo + `(?:\s+(?:on\s+)?(` + pDate + `))?)`
	pDur   = `(?:\s+for\s+(\d+(?:\.\d+)?)\s*(minutes?|mins?|m|hours?|hrs?|h))?`
)

func rx(s string) *regexp.Regexp { return regexp.MustCompile(`(?i)` + s) }

var (
	reEvery    = rx(`\b` + pEvery + pDur + `\b`)
	reAbs      = rx(`\b` + pAbs + pDur + `\b`)
	reDateFull = rx(`^` + pDate + `$`)
	reIn       = rx(`^in\s+(\d+|an?)\s+([a-z]+)$`)
	reWdayFull = rx(`^(next\s+|this\s+)?(` + pWday + `)$`)
	reWday     = rx(`\b` + pWday + `s?\b`)
	reMD       = rx(pMD)
	reMDY      = rx(`^(` + pMD + `)(?:,?\s+(\d{4}))?$`)
	reSlash    = rx(`^(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?$`)
	reNum      = rx(`\d+`)
	reWord     = rx(`[a-z]+`)
	reClock    = rx(`^(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s?(am|pm)?$`)
	reBound    = rx(`(starting|from|until|till|ending)\s+(?:on\s+|at\s+)?(` + pDate + `|` + pClock + `)|(for)\s+(\d+)\s+(day|week|month|year)`)
	reNUnit    = rx(`^(\d+|other)\s+(` + pUnit + `)$`)
	reOn       = rx(`^(?:(other|\d+)\s+)?(week|month)s?\s+on\s+(?:the\s+|day\s+)?(.+)$`)
	reNWday    = rx(`^(\d+|other)\s+(` + pWdays + `)$`)
	reOrd      = rx(`^(` + pOrd + `)\s+(` + pWday + `|workday|day|week|month|year)(\s+of)?`)
	reNthFull  = rx(`^` + pNth + `$`)
	reLoose    = rx(`^(?:at\s+\d{1,2}|\d{1,2}/\d{1,2})$`)
	reHalf     = rx(`^(?:\s*,|\s+and|\s+on(?:\s+the)?)?\s+(?:` + pWday + `|` + pMonth + `|of)\b`)
	reUnitFull = rx(`^` + pUnit + `$`)
)

func floating(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), t.Second(), 0, time.UTC)
}

func day(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

func (p Parser) today() time.Time { return day(p.Now) }

func weekday(s string) int {
	return strings.Index("sunmontuewedthufrisat", strings.ToLower(s)[:3]) / 3
}

func month(s string) time.Month {
	return time.Month(strings.Index("janfebmaraprmayjunjulaugsepoctnovdec", strings.ToLower(s)[:3])/3 + 1)
}

func validDate(y int, m time.Month, d int) (time.Time, bool) {
	t := time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	return t, t.Month() == m && t.Day() == d
}

func lastDay(t time.Time) int { return time.Date(t.Year(), t.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day() }

func addMonths(t time.Time, n, anchor int) time.Time {
	first := time.Date(t.Year(), t.Month()+time.Month(n), 1, t.Hour(), t.Minute(), 0, 0, time.UTC)
	return first.AddDate(0, 0, min(anchor, lastDay(first))-1)
}

func unitOf(s string) string {
	s = strings.TrimSuffix(strings.ToLower(s), "s")
	switch s {
	case "hr":
		return "hour"
	case "min":
		return "minute"
	case "weekday":
		return "workday"
	}
	return s
}

func isWorkday(t time.Time) bool { return t.Weekday() != time.Saturday && t.Weekday() != time.Sunday }

func addUnits(t time.Time, n int, unit string) time.Time {
	switch unit {
	case "day":
		return t.AddDate(0, 0, n)
	case "week":
		return t.AddDate(0, 0, 7*n)
	case "month":
		return addMonths(t, n, t.Day())
	case "quarter":
		return addMonths(t, 3*n, t.Day())
	case "year":
		return addMonths(t, 12*n, t.Day())
	case "hour":
		return t.Add(time.Duration(n) * time.Hour)
	case "minute":
		return t.Add(time.Duration(n) * time.Minute)
	case "workday":
		for n > 0 {
			t = t.AddDate(0, 0, 1)
			if isWorkday(t) {
				n--
			}
		}
	}
	return t
}

func parseClock(s string) (string, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.TrimSpace(strings.TrimPrefix(s, "in the "))
	bare := strings.TrimSpace(strings.TrimPrefix(s, "at "))
	switch bare {
	case "noon", "afternoon":
		if bare == "afternoon" {
			return "14:00", true
		}
		return "12:00", true
	case "midnight":
		return "00:00", true
	case "morning":
		return "09:00", true
	case "evening":
		return "19:00", true
	case "night":
		return "21:00", true
	}
	m := reClock.FindStringSubmatch(s)
	if m == nil {
		return "", false
	}
	h, _ := strconv.Atoi(m[1])
	mi, _ := strconv.Atoi(m[2])
	ampm := strings.ToLower(m[3])
	if ampm != "" && (h < 1 || h > 12) {
		return "", false
	}
	switch {
	case ampm == "pm" && h < 12:
		h += 12
	case ampm == "am" && h == 12:
		h = 0
	case ampm == "" && m[2] == "" && h >= 1 && h <= 7:
		h += 12
	}
	if h > 23 || mi > 59 {
		return "", false
	}
	return fmt.Sprintf("%02d:%02d", h, mi), true
}

func (p Parser) date(s string) (time.Time, string, bool) {
	s = strings.Join(strings.Fields(strings.ToLower(s)), " ")
	t := p.today()
	if !reDateFull.MatchString(s) {
		return t, "", false
	}
	untilWday := func(from time.Time, wd int) time.Time {
		return from.AddDate(0, 0, (wd-int(from.Weekday())+7)%7)
	}
	nextMonday := untilWday(t.AddDate(0, 0, 1), 1)
	switch s {
	case "today", "tod":
		return t, "", true
	case "tonight":
		return t, "21:00", true
	case "tomorrow", "tom", "tmr", "tmrw":
		return t.AddDate(0, 0, 1), "", true
	case "yesterday":
		return t.AddDate(0, 0, -1), "", true
	case "this weekend":
		return untilWday(t, 6), "", true
	case "next weekend":
		return untilWday(nextMonday, 6), "", true
	case "next week":
		return nextMonday, "", true
	case "next month":
		return time.Date(t.Year(), t.Month()+1, 1, 0, 0, 0, 0, time.UTC), "", true
	case "next year":
		return time.Date(t.Year()+1, 1, 1, 0, 0, 0, 0, time.UTC), "", true
	case "end of month", "end of the month", "eom":
		return time.Date(t.Year(), t.Month(), lastDay(t), 0, 0, 0, 0, time.UTC), "", true
	}
	if m := reWdayFull.FindStringSubmatch(s); m != nil {
		wd := weekday(m[2])
		if strings.HasPrefix(m[1], "next") {
			return untilWday(nextMonday, wd), "", true
		}
		return untilWday(t.AddDate(0, 0, 1), wd), "", true
	}
	if m := reIn.FindStringSubmatch(s); m != nil {
		n, err := strconv.Atoi(m[1])
		if err != nil {
			n = 1
		}
		if n > 10000 {
			return t, "", false
		}
		unit := unitOf(m[2])
		if unit == "hour" || unit == "minute" {
			r := addUnits(p.Now, n, unit)
			return day(r), r.Format(timeFmt), true
		}
		return addUnits(t, n, unit), "", true
	}
	if r, err := time.Parse(dateFmt, s); err == nil {
		return r, "", true
	}
	future := func(m time.Month, d int) (time.Time, string, bool) {
		for y := t.Year(); y < t.Year()+9; y++ {
			if r, ok := validDate(y, m, d); ok && !r.Before(t) {
				return r, "", true
			}
		}
		return t, "", false
	}
	if m := reMDY.FindStringSubmatch(s); m != nil {
		d, _ := strconv.Atoi(reNum.FindString(m[1]))
		mo := monthIn(m[1])
		if m[2] != "" {
			y, _ := strconv.Atoi(m[2])
			r, ok := validDate(y, mo, d)
			return r, "", ok
		}
		return future(mo, d)
	}
	if m := reSlash.FindStringSubmatch(s); m != nil {
		a, _ := strconv.Atoi(m[1])
		b, _ := strconv.Atoi(m[2])
		if p.DMY {
			a, b = b, a
		}
		if a < 1 || a > 12 {
			return t, "", false
		}
		if m[3] != "" {
			y, _ := strconv.Atoi(m[3])
			if y < 100 {
				y += 2000
			}
			r, ok := validDate(y, time.Month(a), b)
			return r, "", ok
		}
		return future(time.Month(a), b)
	}
	d, err := strconv.Atoi(reNum.FindString(s))
	if err != nil || d < 1 || d > 31 {
		return t, "", false
	}
	for i := 0; i < 12; i++ {
		first := time.Date(t.Year(), t.Month()+time.Month(i), 1, 0, 0, 0, 0, time.UTC)
		if r, ok := validDate(first.Year(), first.Month(), d); ok && !r.Before(t) {
			return r, "", true
		}
	}
	return t, "", false
}

func monthIn(s string) time.Month {
	for _, w := range reWord.FindAllString(s, -1) {
		if len(w) >= 3 {
			return month(w)
		}
	}
	return 1
}

func minutes(n, unit string) int {
	f, _ := strconv.ParseFloat(n, 64)
	if strings.HasPrefix(strings.ToLower(unit), "h") {
		f *= 60
	}
	return min(int(f), 24*60)
}

func (p Parser) abs(m []string) (*Due, int, bool) {
	lead, ds, ts, end := m[1], m[2], m[3], m[4]
	if m[5] != "" {
		ds, ts, end = m[7], m[5], m[6]
	}
	if strings.TrimSpace(lead) == "the" && !reNthFull.MatchString(ds) {
		return nil, 0, false
	}
	d, hm := p.today(), ""
	if ds != "" {
		var ok bool
		if d, hm, ok = p.date(ds); !ok {
			return nil, 0, false
		}
	}
	if ts != "" {
		c, ok := parseClock(ts)
		if !ok {
			return nil, 0, false
		}
		hm = c
		if ds == "" && hm <= p.Now.Format(timeFmt) {
			d = d.AddDate(0, 0, 1)
		}
	}
	due := &Due{Date: d.Format(dateFmt), Time: hm}
	if end != "" {
		c, ok := parseClock(end)
		if !ok || c <= hm {
			return nil, 0, false
		}
		return due, int(combine(d, c).Sub(combine(d, hm)).Minutes()), true
	}
	if hm != "" && m[8] != "" {
		return due, minutes(m[8], m[9]), true
	}
	return due, 0, true
}

func (p Parser) every(m []string) (*Due, int, bool) {
	r := &Rule{N: 1, Strict: strings.HasSuffix(m[1], "!") || m[4] != ""}
	spec := strings.Join(strings.Fields(strings.ToLower(m[2])), " ")
	hm := ""
	if spec == "" {
		spec = map[string]string{"daily": "day", "weekly": "week", "monthly": "month", "yearly": "year", "annually": "year", "quarterly": "quarter"}[strings.ToLower(m[3])]
	}
	if m[4] != "" {
		spec = strings.Join(strings.Fields(strings.ToLower(m[5])), " ")
	}
	count := func(s string) int {
		if s == "other" {
			return 2
		}
		n, err := strconv.Atoi(s)
		if err != nil {
			return 1
		}
		return n
	}
	if x := reOn.FindStringSubmatch(spec); x != nil {
		spec = x[3]
		if x[2] == "week" {
			if x[1] != "" {
				spec = x[1] + " " + spec
			}
		} else {
			r.Every = count(x[1])
			if r.Every < 1 || r.Every > 120 {
				return nil, 0, false
			}
		}
	}
	switch {
	case strings.HasSuffix(strings.TrimSuffix(spec, "s"), "weekend"):
		r.Kind, r.Weekdays = "weekday", []int{0, 6}
		if f := strings.Fields(spec); len(f) == 2 {
			r.N = count(f[0])
		}
	case spec == "morning" || spec == "afternoon" || spec == "evening" || spec == "night":
		r.Kind = "day"
		hm, _ = parseClock(spec)
	case reUnitFull.MatchString(spec):
		r.Kind = unitOf(spec)
	case reNUnit.MatchString(spec):
		x := reNUnit.FindStringSubmatch(spec)
		r.N, r.Kind = count(x[1]), unitOf(x[2])
	case reNWday.MatchString(spec):
		x := reNWday.FindStringSubmatch(spec)
		r.Kind, r.N = "weekday", count(x[1])
		for _, s := range reWday.FindAllString(x[2], -1) {
			r.Weekdays = append(r.Weekdays, weekday(s))
		}
	case reOrd.MatchString(spec):
		x := reOrd.FindStringSubmatch(spec)
		n := map[string]int{"first": 1, "second": 2, "third": 3, "fourth": 4, "last": -1}[x[1]]
		if n == 0 {
			n, _ = strconv.Atoi(reNum.FindString(x[1]))
		}
		switch x[2] {
		case "week", "month", "year":
			if n < 1 {
				return nil, 0, false
			}
			r.Kind, r.N = x[2], n
		case "day":
			switch {
			case n == -1:
				r.Kind, r.Days = "monthday", []int{31}
			case n > 1 && x[3] == "" && r.Every == 0:
				r.Kind, r.N = "day", n
			default:
				r.Kind, r.Days = "monthday", []int{n}
			}
		case "workday":
			r.Kind, r.N = "nthworkday", n
		default:
			r.Kind, r.N, r.Weekdays = "nth", n, []int{weekday(x[2])}
		}
		if n == 0 || (r.Kind == "nth" && n > 5) || (r.Kind == "nthworkday" && n > 20) || n > 31 {
			return nil, 0, false
		}
	case reMD.MatchString(spec):
		r.Kind = "date"
		for _, s := range reMD.FindAllString(spec, -1) {
			d, _ := strconv.Atoi(reNum.FindString(s))
			t, ok := validDate(2024, monthIn(s), d)
			if !ok {
				return nil, 0, false
			}
			r.Dates = append(r.Dates, t.Format("01-02"))
		}
	case reWday.MatchString(spec):
		r.Kind = "weekday"
		for _, s := range reWday.FindAllString(spec, -1) {
			r.Weekdays = append(r.Weekdays, weekday(s))
		}
	default:
		r.Kind = "monthday"
		for _, s := range reNum.FindAllString(spec, -1) {
			d, _ := strconv.Atoi(s)
			if d < 1 || d > 31 {
				return nil, 0, false
			}
			r.Days = append(r.Days, d)
		}
	}
	if r.Kind == "quarter" {
		r.Kind, r.N = "month", r.N*3
	}
	if r.N == 0 || r.N > 1000 {
		return nil, 0, false
	}
	for _, s := range []string{m[6], m[8]} {
		if s != "" {
			c, ok := parseClock(s)
			if !ok {
				return nil, 0, false
			}
			hm = c
		}
	}
	start, started := p.today(), false
	forN, forUnit := 0, ""
	for _, b := range reBound.FindAllStringSubmatch(m[7], -1) {
		if b[3] != "" {
			forN, _ = strconv.Atoi(b[4])
			forUnit = strings.ToLower(b[5])
			continue
		}
		if c, ok := parseClock(b[2]); ok {
			hm = c
			continue
		}
		d, _, ok := p.date(b[2])
		if !ok {
			return nil, 0, false
		}
		if k := strings.ToLower(b[1]); k == "starting" || k == "from" {
			start, started = d, true
		} else {
			r.Until = d.Format(dateFmt)
		}
	}
	if forN > 0 {
		if forN > 10000 {
			return nil, 0, false
		}
		r.Until = addUnits(start, forN, forUnit).AddDate(0, 0, -1).Format(dateFmt)
	}
	if !started && m[4] != "" {
		start = addUnits(start, r.N, r.Kind)
	}
	r.Anchor = start.Day()
	first := start
	if r.sub() {
		at := start
		if hm != "" {
			at = combine(start, hm)
		} else if !started {
			at = addUnits(p.Now, r.N, r.Kind)
		}
		at = skip(at, p.Now, r.N, r.Kind)
		first, hm = day(at), at.Format(timeFmt)
	} else {
		if r.pattern() {
			first = r.scan(start.AddDate(0, 0, -1))
		} else if r.Kind == "workday" {
			for !isWorkday(first) {
				first = first.AddDate(0, 0, 1)
			}
		}
		if !started && hm != "" && first.Equal(p.today()) && hm <= p.Now.Format(timeFmt) {
			if r.pattern() {
				first = r.scan(first)
			} else {
				first = r.next(first)
			}
		}
	}
	due := &Due{Date: first.Format(dateFmt), Time: hm, Rule: r}
	if hm != "" && m[9] != "" {
		return due, minutes(m[9], m[10]), true
	}
	return due, 0, true
}

func combine(d time.Time, hm string) time.Time {
	t, _ := time.Parse(timeFmt, hm)
	return time.Date(d.Year(), d.Month(), d.Day(), t.Hour(), t.Minute(), 0, 0, time.UTC)
}

func (r *Rule) sub() bool { return r.Kind == "hour" || r.Kind == "minute" }

func (r *Rule) pattern() bool {
	switch r.Kind {
	case "weekday", "monthday", "date", "nth", "nthworkday":
		return true
	}
	return false
}

func (r *Rule) matches(t time.Time) bool {
	last := lastDay(t)
	switch r.Kind {
	case "weekday":
		for _, w := range r.Weekdays {
			if int(t.Weekday()) == w {
				return true
			}
		}
	case "monthday":
		for _, d := range r.Days {
			if t.Day() == min(d, last) {
				return true
			}
		}
	case "date":
		for _, d := range r.Dates {
			if t.Format("01-02") == d {
				return true
			}
		}
	case "nth":
		if len(r.Weekdays) == 0 || int(t.Weekday()) != r.Weekdays[0] {
			return false
		}
		if r.N < 0 {
			return t.Day()+7 > last
		}
		return (t.Day()-1)/7+1 == r.N
	case "nthworkday":
		if !isWorkday(t) {
			return false
		}
		n := 0
		if r.N < 0 {
			for d := t.AddDate(0, 0, 1); d.Month() == t.Month(); d = d.AddDate(0, 0, 1) {
				if isWorkday(d) {
					return false
				}
			}
			return true
		}
		for d := t; d.Month() == t.Month(); d = d.AddDate(0, 0, -1) {
			if isWorkday(d) {
				n++
			}
		}
		return n == r.N
	}
	return false
}

func (r *Rule) scan(after time.Time) time.Time {
	t := after
	for i := 0; i < 366*9; i++ {
		t = t.AddDate(0, 0, 1)
		if r.matches(t) {
			return t
		}
	}
	return after.AddDate(1, 0, 0)
}

func monday(t time.Time) time.Time { return t.AddDate(0, 0, -(int(t.Weekday())+6)%7) }

func (r *Rule) next(t time.Time) time.Time {
	n := max(r.N, 1)
	switch {
	case r.Kind == "weekday" && n > 1:
		x := r.scan(t)
		if monday(x).After(monday(t)) {
			x = x.AddDate(0, 0, 7*(n-1))
		}
		return x
	case r.Every > 1 && r.pattern():
		x := r.scan(t)
		if x.Month() != t.Month() || x.Year() != t.Year() {
			x = r.scan(time.Date(t.Year(), t.Month()+time.Month(r.Every), 0, 0, 0, 0, 0, time.UTC))
		}
		return x
	case r.pattern():
		return r.scan(t)
	case r.Kind == "month":
		return addMonths(t, n, max(r.Anchor, t.Day()))
	case r.Kind == "year":
		return addMonths(t, 12*n, max(r.Anchor, t.Day()))
	case r.Kind == "day" || r.Kind == "week" || r.Kind == "workday" || r.sub():
		return addUnits(t, n, r.Kind)
	}
	return t.AddDate(0, 0, 1)
}

func skip(at, now time.Time, n int, unit string) time.Time {
	if at.After(now) {
		return at
	}
	sec := int64(addUnits(at, n, unit).Sub(at) / time.Second)
	return time.Unix(at.Unix()+((now.Unix()-at.Unix())/sec+1)*sec, 0).UTC()
}

func (d *Due) Advance(now time.Time) *Due {
	now = floating(now)
	rule := *d.Rule
	r := &rule
	cur, err := time.Parse(dateFmt, d.Date)
	if err != nil {
		cur = day(now)
	}
	limit := day(now)
	if r.sub() {
		limit = now
		cur = combine(cur, d.Time)
	}
	if r.Strict && !(r.pattern() && cur.After(limit)) {
		cur = limit
		r.Anchor = limit.Day()
	}
	cur = r.next(cur)
	if r.sub() {
		cur = skip(cur, limit, max(r.N, 1), r.Kind)
	}
	for i := 0; !cur.After(limit) && i < 1000000; i++ {
		cur = r.next(cur)
	}
	if r.Until != "" && cur.Format(dateFmt) > r.Until {
		return nil
	}
	n := *d
	n.Date, n.Rule = cur.Format(dateFmt), r
	if r.sub() {
		n.Time = cur.Format(timeFmt)
	}
	return &n
}

func edgeOK(s string, a, b int) bool {
	return (a == 0 || strings.ContainsRune(" \t\n(\x00", rune(s[a-1]))) &&
		(b == len(s) || strings.ContainsRune(" \t\n),.;:!?\x00", rune(s[b])))
}

func groups(s string, ix []int) []string {
	out := make([]string, len(ix)/2)
	for i := range out {
		if ix[2*i] >= 0 {
			out[i] = s[ix[2*i]:ix[2*i+1]]
		}
	}
	return out
}

func blank(s string) bool { return strings.Trim(s, " \t\n\x00.,;:!?)") == "" }

func vague(s, hit string, m []string, b int) bool {
	if strings.TrimSpace(hit) == "Tom" && strings.TrimSpace(s) != hit {
		return true
	}
	if m[1] != "" || blank(s[b:]) {
		return false
	}
	date, at := m[2], m[3]
	if m[5] != "" {
		date, at = m[7], m[5]
	}
	if w := strings.ToLower(date); at == "" && (w == "sat" || w == "sun" || w == "wed") {
		return true
	}
	if date == "" {
		return reLoose.MatchString(at)
	}
	return at == "" && (reNthFull.MatchString(date) || reLoose.MatchString(date))
}

type found struct {
	a, b int
	due  *Due
	dur  int
}

func (p Parser) find(s string, ignore map[string]bool) *found {
	p.Now = floating(p.Now)
	try := func(re *regexp.Regexp, conv func([]string) (*Due, int, bool)) *found {
		all := re.FindAllStringSubmatchIndex(s, -1)
		for i := len(all) - 1; i >= 0; i-- {
			ix := all[i]
			a, b := ix[0], ix[1]
			m := groups(s, ix)
			due, dur, ok := conv(m)
			if !ok {
				continue
			}
			if k := len(ix) - 4; dur == 0 && ix[k] >= 0 {
				head := strings.TrimRight(s[a:ix[k]], " \t\n\f\r")
				b = a + len(strings.TrimRight(head[:len(head)-3], " \t\n\f\r"))
			}
			if !edgeOK(s, a, b) || ignore[strings.ToLower(s[a:b])] {
				continue
			}
			if re == reAbs && vague(s, s[a:b], m, b) {
				continue
			}
			if re == reEvery && reHalf.MatchString(s[b:]) {
				return &found{}
			}
			due.Text = strings.TrimSpace(s[a:b])
			return &found{a, b, due, dur}
		}
		return nil
	}
	if f := try(reEvery, p.every); f != nil {
		if f.due == nil {
			return nil
		}
		return f
	}
	return try(reAbs, p.abs)
}

type DateResult struct {
	Due      *Due `json:"due"`
	Duration int  `json:"duration"`
}

func (p Parser) ParseDate(s string) (DateResult, error) {
	s = strings.TrimSpace(s)
	f := p.find(s, nil)
	if f == nil || f.a != 0 || f.b != len(s) {
		return DateResult{}, fmt.Errorf("can't read %q as a date", s)
	}
	return DateResult{f.due, f.dur}, nil
}
