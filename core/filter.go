package core

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

type pred func(*Task) bool

type FilterList struct {
	Query string   `json:"query"`
	IDs   []string `json:"ids"`
}

type filterParser struct {
	p    Parser
	st   *State
	toks []string
	pos  int
}

var (
	reDays      = rx(`^(?:next\s+)?(\d+)\s+days?$`)
	reRelDays   = rx(`^([+-]?\d+)\s+(hour|day|week|month|year)s?$`)
	reDateAtom  = rx(`^(date|due|deadline|created)(?:\s+(before|after))?\s*:\s*(.+)$`)
	reSearch    = rx(`^search\s*:\s*(.+)$`)
	unsupported = rx(`^(assigned|shared|workspace|added by)`)
)

var tidyQuery = strings.NewReplacer("! ", "!", "( ", "(", " )", ")")

func splitQuery(q string) []string {
	var toks []string
	cur := ""
	flush := func() {
		if s := strings.TrimSpace(cur); s != "" {
			toks = append(toks, s)
		}
		cur = ""
	}
	esc := false
	for _, r := range q {
		switch {
		case esc:
			cur += "\\" + string(r)
			esc = false
		case r == '\\':
			esc = true
		case strings.ContainsRune("&|!(),", r):
			flush()
			toks = append(toks, string(r))
		default:
			cur += string(r)
		}
	}
	flush()
	return toks
}

func (f *filterParser) peek() string {
	if f.pos < len(f.toks) {
		return f.toks[f.pos]
	}
	return ""
}

func (f *filterParser) or() (pred, error) {
	l, err := f.and()
	for err == nil && f.peek() == "|" {
		f.pos++
		var r pred
		if r, err = f.and(); err == nil {
			a := l
			l = func(t *Task) bool { return a(t) || r(t) }
		}
	}
	return l, err
}

func (f *filterParser) and() (pred, error) {
	l, err := f.unary()
	for err == nil && f.peek() == "&" {
		f.pos++
		var r pred
		if r, err = f.unary(); err == nil {
			a := l
			l = func(t *Task) bool { return a(t) && r(t) }
		}
	}
	return l, err
}

func (f *filterParser) unary() (pred, error) {
	t := f.peek()
	f.pos++
	switch t {
	case "":
		return nil, fmt.Errorf("the filter ends where a condition should be")
	case "!":
		x, err := f.unary()
		if err != nil {
			return nil, err
		}
		return func(t *Task) bool { return !x(t) }, nil
	case "(":
		x, err := f.or()
		if err != nil {
			return nil, err
		}
		if f.peek() != ")" {
			return nil, fmt.Errorf("a closing bracket is missing")
		}
		f.pos++
		return x, nil
	case "&", "|", ")", ",":
		return nil, fmt.Errorf("unexpected %q", t)
	}
	return f.atom(t)
}

func glob(s string) *regexp.Regexp {
	out, esc := "", false
	for _, r := range s {
		switch {
		case esc:
			out += regexp.QuoteMeta(string(r))
			esc = false
		case r == '\\':
			esc = true
		case r == '*':
			out += ".*"
		default:
			out += regexp.QuoteMeta(string(r))
		}
	}
	return rx(`^` + out + `$`)
}

func (f *filterParser) date(s string) (string, string, error) {
	s = strings.TrimSpace(s)
	now := floating(f.p.Now)
	if m := reRelDays.FindStringSubmatch(s); m != nil {
		n := 0
		fmt.Sscanf(m[1], "%d", &n)
		at, hm := addUnits(now, n, unitOf(m[2])), ""
		if unitOf(m[2]) == "hour" {
			hm = at.Format(timeFmt)
		}
		return at.Format(dateFmt), hm, nil
	}
	r, err := f.p.ParseDate(s)
	if err != nil {
		return "", "", err
	}
	return r.Due.Date, r.Due.Time, nil
}

func overdue(t *Task, now time.Time) bool {
	if t.Due == nil {
		return false
	}
	today := now.Format(dateFmt)
	return t.Due.Date < today || (t.Due.Date == today && t.Due.Time != "" && t.Due.Time < now.Format(timeFmt))
}

func (f *filterParser) atom(s string) (pred, error) {
	low := strings.ToLower(strings.Join(strings.Fields(s), " "))
	now := floating(f.p.Now)
	today := now.Format(dateFmt)
	switch low {
	case "all", "view all":
		return func(*Task) bool { return true }, nil
	case "overdue", "over due", "od":
		return func(t *Task) bool { return overdue(t, now) }, nil
	case "no date", "no due date":
		return func(t *Task) bool { return t.Due == nil }, nil
	case "no time":
		return func(t *Task) bool { return t.Due == nil || t.Due.Time == "" }, nil
	case "no deadline":
		return func(t *Task) bool { return t.Deadline == "" }, nil
	case "no labels", "no label":
		return func(t *Task) bool { return len(t.Labels) == 0 }, nil
	case "recurring":
		return func(t *Task) bool { return t.Due != nil && t.Due.Rule != nil }, nil
	case "subtask":
		return func(t *Task) bool { return t.ParentID != "" }, nil
	case "uncompletable":
		return func(t *Task) bool { return strings.HasPrefix(t.Content, "* ") }, nil
	case "no priority":
		low = "p4"
	}
	if len(low) == 2 && low[0] == 'p' && low[1] >= '1' && low[1] <= '4' {
		n := int(low[1] - '0')
		return func(t *Task) bool { return t.Priority == n }, nil
	}
	if unsupported.MatchString(low) {
		return nil, fmt.Errorf("%q needs shared projects, which this app doesn't have", s)
	}
	if m := reSearch.FindStringSubmatch(s); m != nil {
		w := strings.TrimSpace(m[1])
		if !strings.ContainsAny(w, `*\`) {
			w = strings.ToLower(w)
			return func(t *Task) bool { return strings.Contains(strings.ToLower(t.Content), w) }, nil
		}
		q := glob("*" + w + "*")
		return func(t *Task) bool { return q.MatchString(t.Content) }, nil
	}
	if m := reDays.FindStringSubmatch(low); m != nil {
		n := 0
		fmt.Sscanf(m[1], "%d", &n)
		end := now.AddDate(0, 0, n-1).Format(dateFmt)
		return func(t *Task) bool { return t.Due != nil && t.Due.Date >= today && t.Due.Date <= end }, nil
	}
	if m := reDateAtom.FindStringSubmatch(s); m != nil {
		d, hm, err := f.date(m[3])
		if err != nil {
			return nil, err
		}
		field, op := strings.ToLower(m[1]), strings.ToLower(m[2])
		if x, e := time.Parse(dateFmt, d); e == nil && field == "created" && d > today && !strings.Contains(m[3], d[:4]) {
			d = x.AddDate(-1, 0, 0).Format(dateFmt)
		}
		return func(t *Task) bool {
			v := ""
			switch field {
			case "deadline":
				v = t.Deadline
			case "created":
				v = t.CreatedAt[:min(10, len(t.CreatedAt))]
			default:
				if t.Due != nil {
					v = t.Due.Date
					if op != "" && hm != "" && t.Due.Time != "" && v == d {
						return op == "before" && t.Due.Time < hm || op == "after" && t.Due.Time > hm
					}
				}
			}
			switch {
			case v == "":
				return false
			case op == "before":
				return v < d
			case op == "after":
				return v > d
			}
			return v == d
		}, nil
	}
	if strings.HasPrefix(s, "@") {
		g := glob(s[1:])
		return func(t *Task) bool {
			for _, l := range t.Labels {
				if g.MatchString(l) {
					return true
				}
			}
			return false
		}, nil
	}
	if strings.HasPrefix(s, "#") {
		deep := strings.HasPrefix(s, "##")
		g := glob(strings.TrimSpace(strings.TrimLeft(s, "#")))
		ids := map[string]bool{}
		if g.MatchString("Inbox") {
			ids["inbox"] = true
		}
		for _, p := range f.st.Projects {
			if g.MatchString(p.Name) {
				ids[p.ID] = true
			}
		}
		for grew := deep; grew; {
			grew = false
			for _, p := range f.st.Projects {
				if !ids[p.ID] && ids[p.ParentID] {
					ids[p.ID], grew = true, true
				}
			}
		}
		if len(ids) == 0 {
			return nil, fmt.Errorf("there is no project called %q", strings.TrimLeft(s, "#"))
		}
		return func(t *Task) bool { return ids[t.ProjectID] }, nil
	}
	if strings.HasPrefix(s, "/") {
		g := glob(s[1:])
		ids := map[string]bool{}
		for _, x := range f.st.Sections {
			if g.MatchString(x.Name) {
				ids[x.ID] = true
			}
		}
		return func(t *Task) bool { return t.SectionID != "" && ids[t.SectionID] }, nil
	}
	d, _, err := f.date(s)
	if err != nil {
		return nil, fmt.Errorf("%q isn't a filter condition", s)
	}
	return func(t *Task) bool { return t.Due != nil && t.Due.Date == d }, nil
}

func runFilter(p Parser, st *State, query string, done bool) ([]FilterList, error) {
	f := &filterParser{p: p, st: st, toks: splitQuery(query)}
	archived := map[string]bool{}
	for _, pr := range st.Projects {
		archived[pr.ID] = pr.Archived
	}
	var out []FilterList
	for {
		start := f.pos
		fn, err := f.or()
		if err != nil {
			return nil, err
		}
		list := FilterList{Query: tidyQuery.Replace(strings.Join(f.toks[start:f.pos], " ")), IDs: []string{}}
		for i := range st.Tasks {
			if t := &st.Tasks[i]; (done || !t.Done) && !archived[t.ProjectID] && fn(t) {
				list.IDs = append(list.IDs, t.ID)
			}
		}
		out = append(out, list)
		if f.peek() == "" {
			return out, nil
		}
		if f.peek() != "," {
			return nil, fmt.Errorf("expected & or | before %q", f.peek())
		}
		f.pos++
	}
}
