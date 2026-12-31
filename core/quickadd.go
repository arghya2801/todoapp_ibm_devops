package core

import (
	"sort"
	"strconv"
	"strings"
)

type Segment struct {
	Text string `json:"text"`
	Kind string `json:"kind"`
}

type Parsed struct {
	Segments  []Segment  `json:"segments"`
	Content   string     `json:"content"`
	Due       *Due       `json:"due"`
	Duration  int        `json:"duration"`
	Deadline  string     `json:"deadline"`
	Priority  int        `json:"priority"`
	Labels    []string   `json:"labels"`
	ProjectID string     `json:"projectId"`
	SectionID string     `json:"sectionId"`
	Reminders []Reminder `json:"reminders"`
}

var (
	reDeadline = rx(`\{([^{}]+)\}`)
	rePriority = rx(`\bp([1-4])\b`)
	reLabel    = rx(`@[\p{L}\p{N}_\-/]+`)
	reBefore   = rx(`!\s?(\d+)\s*(minutes?|mins?|m|hours?|hrs?|h|days?|d)(?:\s+before)?\b`)
	reRemind   = rx(`!\s?(` + pAbs + `)\b`)
)

type mark struct {
	a, b int
	kind string
}

func quickAdd(p Parser, st *State, text, projectID string, ignore []string, original string) Parsed {
	for range 12 {
		n := len(ignore)
		if original != "" {
			for _, x := range parseQuickAdd(p, st, original, projectID, ignore).Segments {
				if x.Kind != "" {
					ignore = append(ignore, x.Text)
				}
			}
		}
		if len(ignore) == n {
			break
		}
	}
	return parseQuickAdd(p, st, text, projectID, ignore)
}

func parseQuickAdd(p Parser, st *State, text, projectID string, ignoreList []string) Parsed {
	out := Parsed{Segments: []Segment{}, Labels: []string{}, Reminders: []Reminder{}}
	ignore := map[string]bool{}
	for _, s := range ignoreList {
		ignore[strings.ToLower(s)] = true
	}
	buf := []byte(text)
	var marks []mark
	take := func(a, b int, kind string) bool {
		if ignore[strings.ToLower(text[a:b])] || !edgeOK(string(buf), a, b) {
			return false
		}
		marks = append(marks, mark{a, b, kind})
		for i := a; i < b; i++ {
			buf[i] = 0
		}
		return true
	}

	if ix := reDeadline.FindStringSubmatchIndex(text); ix != nil {
		if r, err := p.ParseDate(text[ix[2]:ix[3]]); err == nil && r.Due.Rule == nil && take(ix[0], ix[1], "deadline") {
			out.Deadline = r.Due.Date
		}
	}
	for _, ix := range reBefore.FindAllStringSubmatchIndex(string(buf), -1) {
		n, _ := strconv.Atoi(text[ix[2]:ix[3]])
		switch strings.ToLower(text[ix[4]:ix[5]])[0] {
		case 'h':
			n *= 60
		case 'd':
			n *= 1440
		}
		if n >= 0 && n <= 525600 && take(ix[0], ix[1], "reminder") {
			out.Reminders = append(out.Reminders, Reminder{Before: n})
		}
	}
	for _, ix := range reRemind.FindAllStringSubmatchIndex(string(buf), -1) {
		r, err := p.ParseDate(text[ix[2]:ix[3]])
		if err == nil && take(ix[0], ix[1], "reminder") {
			hm := r.Due.Time
			if hm == "" {
				hm = "09:00"
			}
			out.Reminders = append(out.Reminders, Reminder{At: r.Due.Date + "T" + hm})
		}
	}
	for _, ix := range rePriority.FindAllStringSubmatchIndex(string(buf), -1) {
		if out.Priority == 0 && take(ix[0], ix[1], "priority") {
			out.Priority = int(text[ix[2]] - '0')
		}
	}

	named := func(sigil byte, name string) (int, int, bool) {
		if name == "" {
			return 0, 0, false
		}
		want := string(sigil) + strings.ToLower(name)
		low := strings.ToLower(string(buf))
		if len(low) != len(buf) {
			low = string(buf)
			want = string(sigil) + name
		}
		for from := 0; ; {
			i := strings.Index(low[from:], want)
			if i < 0 {
				return 0, 0, false
			}
			a := from + i
			if b := a + len(want); edgeOK(low, a, b) {
				return a, b, true
			}
			from = a + 1
		}
	}
	projects := append([]Project{}, st.Projects...)
	sort.SliceStable(projects, func(i, j int) bool { return len(projects[i].Name) > len(projects[j].Name) })
	for _, pr := range projects {
		if pr.Archived {
			continue
		}
		if a, b, ok := named('#', pr.Name); ok && take(a, b, "project") {
			out.ProjectID = pr.ID
			break
		}
	}
	if out.ProjectID == "" {
		if a, b, ok := named('#', "Inbox"); ok && take(a, b, "project") {
			out.ProjectID = "inbox"
		}
	}
	target := out.ProjectID
	if target == "" {
		target = projectID
	}
	sections := append([]Section{}, st.Sections...)
	sort.SliceStable(sections, func(i, j int) bool { return len(sections[i].Name) > len(sections[j].Name) })
	for _, se := range sections {
		if se.ProjectID != target {
			continue
		}
		if a, b, ok := named('/', se.Name); ok && take(a, b, "section") {
			out.SectionID = se.ID
			break
		}
	}
	labels := append([]Label{}, st.Labels...)
	sort.SliceStable(labels, func(i, j int) bool { return len(labels[i].Name) > len(labels[j].Name) })
	for _, l := range labels {
		if a, b, ok := named('@', l.Name); ok && take(a, b, "label") {
			out.Labels = append(out.Labels, l.Name)
		}
	}
	for _, ix := range reLabel.FindAllStringIndex(string(buf), -1) {
		if take(ix[0], ix[1], "label") {
			out.Labels = append(out.Labels, text[ix[0]+1:ix[1]])
		}
	}
	if f := p.find(string(buf), ignore); f != nil && take(f.a, f.b, "date") {
		out.Due, out.Duration = f.due, f.dur
	}

	sort.Slice(marks, func(i, j int) bool { return marks[i].a < marks[j].a })
	pos, rest := 0, ""
	for _, m := range marks {
		if m.a > pos {
			out.Segments = append(out.Segments, Segment{text[pos:m.a], ""})
			rest += text[pos:m.a]
		}
		out.Segments = append(out.Segments, Segment{text[m.a:m.b], m.kind})
		pos = m.b
	}
	if pos < len(text) {
		out.Segments = append(out.Segments, Segment{text[pos:], ""})
		rest += text[pos:]
	}
	out.Content = strings.Join(strings.Fields(rest), " ")
	return out
}
