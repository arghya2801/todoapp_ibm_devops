package core

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var wed = time.Date(2026, 1, 14, 10, 0, 0, 0, time.Local)

func open(t *testing.T) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "data.json"))
	if err != nil {
		t.Fatal(err)
	}
	s.now = func() time.Time { return wed }
	t.Cleanup(s.Close)
	return s
}

func must(t *testing.T) func(Result, error) Result {
	return func(r Result, err error) Result {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
}

func TestDates(t *testing.T) {
	p := Parser{Now: wed}
	for in, want := range map[string]string{
		"today": "2026-01-14", "tom": "2026-01-15", "yesterday": "2026-01-13", "fri": "2026-01-16", "wed": "2026-01-21",
		"next week": "2026-01-19", "next fri": "2026-01-23", "this weekend": "2026-01-17", "next month": "2026-02-01",
		"in 3 days": "2026-01-17", "in 2 hours": "2026-01-14 12:00", "in a week": "2026-01-21", "jan 3": "2027-01-03", "3rd march 2028": "2028-03-03",
		"tomorrow at 5pm": "2026-01-15 17:00", "9am": "2026-01-15 09:00", "11:30": "2026-01-14 11:30", "noon": "2026-01-14 12:00",
		"at 5": "2026-01-14 17:00", "tomorrow morning": "2026-01-15 09:00", "5pm fri": "2026-01-16 17:00", "10/5": "2026-10-05",
		"2026-03-04": "2026-03-04", "27th": "2026-01-27", "end of month": "2026-01-31", "feb 29": "2028-02-29",
		"every day": "2026-01-14", "every day at 9am": "2026-01-15 09:00", "every weekday": "2026-01-14", "every mon, fri": "2026-01-16",
		"every other fri": "2026-01-16", "every other wed at 9am": "2026-01-21 09:00", "every 15th workday": "2026-01-21", "every last workday at 3pm": "2026-01-30 15:00",
		"every 1st wed": "2026-02-04", "every 2, 15, 27": "2026-01-15", "every 14 jan, 14 apr": "2026-01-14",
		"every day starting aug 3": "2026-08-03", "every 12 hours starting at 9pm": "2026-01-14 21:00", "monthly": "2026-01-14",
		"after 10 days": "2026-01-24", "every weekend": "2026-01-17", "every morning": "2026-01-15 09:00", "every last day": "2026-01-31",
		"every week on monday": "2026-01-19", "every 2 weeks on fri": "2026-01-16", "every month on the 5th": "2026-02-05", "every other mon, wed": "2026-01-14",
		"every 4th of july": "2026-07-04", "every 3 fridays": "2026-01-16", "every second day": "2026-01-14", "every 2 months on the 1st mon": "2026-02-02", "every 15th day of the month": "2026-01-15", "on the 1st": "2026-02-01",
	} {
		r, err := p.ParseDate(in)
		if err != nil {
			t.Errorf("%q: %v", in, err)
			continue
		}
		got := strings.TrimSpace(r.Due.Date + " " + r.Due.Time)
		if got != want {
			t.Errorf("%q = %s, want %s", in, got, want)
		}
		if rec := strings.HasPrefix(in, "every") || in == "monthly" || in == "after 10 days"; rec != (r.Due.Rule != nil) {
			t.Errorf("%q: recurring = %v", in, r.Due.Rule != nil)
		}
	}
	for _, bad := range []string{"", "banana", "feb 30", "25:00", "every", "every 40", "13/45"} {
		if r, err := p.ParseDate(bad); err == nil {
			t.Errorf("%q parsed as %+v", bad, r.Due)
		}
	}
	if r, _ := (Parser{Now: wed, DMY: true}).ParseDate("10/5"); r.Due == nil || r.Due.Date != "2026-05-10" {
		t.Error("day-first dates")
	}
}

func TestAdvance(t *testing.T) {
	for _, c := range []struct{ phrase, due, now, want string }{
		{"every day", "2026-01-14", "2026-01-14T10:00", "2026-01-15"},
		{"every day", "2026-01-01", "2026-01-14T10:00", "2026-01-15"},
		{"every day", "2026-01-20", "2026-01-14T10:00", "2026-01-21"},
		{"every weekday", "2026-01-16", "2026-01-16T10:00", "2026-01-19"},
		{"every other fri", "2026-01-16", "2026-01-16T10:00", "2026-01-30"},
		{"every 3 days", "2026-01-14", "2026-01-15T10:00", "2026-01-17"},
		{"every! 3 months", "2026-01-01", "2026-01-20T10:00", "2026-04-20"},
		{"every mon, fri", "2026-01-16", "2026-01-16T10:00", "2026-01-19"},
		{"every 2nd tue", "2026-01-13", "2026-01-14T10:00", "2026-02-10"},
		{"every 31", "2026-01-31", "2026-01-31T10:00", "2026-02-28"},
		{"every 12 hours starting at 9pm", "2026-01-14", "2026-01-14T21:30", "2026-01-15"},
		{"every other mon, wed", "2026-01-14", "2026-01-14T10:00", "2026-01-26"},
		{"every other mon, wed", "2026-01-26", "2026-01-26T10:00", "2026-01-28"},
		{"every 3 fridays", "2026-01-16", "2026-01-16T10:00", "2026-02-06"},
		{"every 2 months on the 5th", "2026-02-05", "2026-02-05T10:00", "2026-04-05"},
		{"every second day", "2026-01-14", "2026-01-14T10:00", "2026-01-16"},
		{"every! month", "2026-01-14", "2026-02-03T10:00", "2026-03-03"},
		{"after 1 month", "2026-02-14", "2026-03-03T10:00", "2026-04-03"},
		{"every day until jan 14", "2026-01-14", "2026-01-14T10:00", ""},
	} {
		r, err := Parser{Now: wed}.ParseDate(c.phrase)
		if err != nil {
			t.Errorf("%q: %v", c.phrase, err)
			continue
		}
		r.Due.Date = c.due
		now, _ := time.Parse(dateTimeFmt, c.now)
		got := ""
		if d := r.Due.Advance(now); d != nil {
			got = d.Date
		}
		if got != c.want {
			t.Errorf("%q from %s at %s = %q, want %q", c.phrase, c.due, c.now, got, c.want)
		}
	}
	d := &Due{Date: "2026-01-31", Rule: &Rule{Kind: "month", N: 1, Anchor: 31}}
	for _, want := range []string{"2026-02-28", "2026-03-31", "2026-04-30"} {
		now, _ := time.Parse(dateFmt, d.Date)
		if d = d.Advance(now); d.Date != want {
			t.Fatalf("month end drifted: %s, want %s", d.Date, want)
		}
	}
}

func TestQuickAdd(t *testing.T) {
	s := open(t)
	home := must(t)(s.Add("project", map[string]any{"name": "Home Office"})).ID
	sec := must(t)(s.Add("section", map[string]any{"name": "Errands", "projectId": home})).ID
	in := "Buy café beans tomorrow at 5pm for 45min p2 @shop #home office /errands {jan 30} !30 min before"
	r := s.ParseQuickAdd(in, "inbox", nil, "")
	if r.Content != "Buy café beans" || r.Due == nil || r.Due.Time != "17:00" || r.Duration != 45 || r.Priority != 2 ||
		r.ProjectID != home || r.SectionID != sec || r.Deadline != "2026-01-30" || len(r.Labels) != 1 || len(r.Reminders) != 1 || r.Reminders[0].Before != 30 {
		t.Errorf("got %+v due %+v", r, r.Due)
	}
	joined := ""
	for _, x := range r.Segments {
		joined += x.Text
	}
	if joined != in {
		t.Errorf("segments lost text: %q", joined)
	}
	if r := s.ParseQuickAdd("Plan monday review", "inbox", []string{"monday"}, ""); r.Due != nil || r.Content != "Plan monday review" {
		t.Errorf("ignored word still parsed: %+v", r)
	}
	for _, plain := range []string{"mail a@b.com", "read example.com/today", "ship v2/p1x", "cook for 2 hours", "win #1 prize", "Look at 3 flats", "Buy 2nd monitor", "Email Tom about invoice", "Buy 1/2 lb butter"} {
		if r := s.ParseQuickAdd(plain, "inbox", nil, ""); r.Content != plain {
			t.Errorf("%q became %q", plain, r.Content)
		}
	}
}

func TestFilters(t *testing.T) {
	s := open(t)
	work := must(t)(s.Add("project", map[string]any{"name": "Work"})).ID
	sub := must(t)(s.Add("project", map[string]any{"name": "Design", "parentId": work})).ID
	add := func(name, project, due string, pri int, labels ...string) {
		f := map[string]any{"content": name, "projectId": project, "priority": pri, "labels": labels}
		if due != "" {
			f["due"] = map[string]any{"date": due}
		}
		must(t)(s.Add("task", f))
	}
	add("a", work, "2026-01-14", 1, "home")
	add("b", sub, "2026-01-10", 2, "homework")
	add("c", "inbox", "", 4)
	add("d", "inbox", "2026-01-20", 1)
	for q, want := range map[string]string{
		"today & p1": "a", "(today | overdue) & @home*": "ab", "#Work": "a", "##Work": "ab", "!##Work & p1": "d",
		"no date": "c", "7 days": "ad", "overdue, p1": "b/ad", "date before: jan 14": "b", "date after: today": "d", "search: C": "c", "All & !#Inbox": "ab", "p1 | p2 & today": "ad",
	} {
		lists, err := s.RunFilter(q, false)
		if err != nil {
			t.Errorf("%q: %v", q, err)
			continue
		}
		var got []string
		for _, l := range lists {
			x := ""
			for _, id := range l.IDs {
				x += s.st.task(id).Content
			}
			got = append(got, x)
		}
		if strings.Join(got, "/") != want {
			t.Errorf("%q = %v, want %s", q, got, want)
		}
	}
	for _, bad := range []string{"", "today &", "(p1", "p1 p2 |", "assigned to: me", "#Nope", "p1)"} {
		if _, err := s.RunFilter(bad, false); err == nil {
			t.Errorf("%q should fail", bad)
		}
	}
}

func TestStore(t *testing.T) {
	s := open(t)
	a := must(t)(s.Add("task", map[string]any{"content": "a", "labels": []string{"New"}})).ID
	b := must(t)(s.Add("task", map[string]any{"content": "b", "parentId": a})).ID
	c := must(t)(s.Add("task", map[string]any{"content": "c"})).ID
	if len(s.st.Labels) != 1 {
		t.Error("typed label wasn't created")
	}
	if _, err := s.Move("task", []string{a}, Dest{ProjectID: "inbox", ParentID: b}); err == nil {
		t.Error("cycle allowed")
	}
	if _, err := s.Add("task", map[string]any{"content": "  "}); err == nil {
		t.Error("blank task allowed")
	}
	p := must(t)(s.Add("project", map[string]any{"name": "P"})).ID
	must(t)(s.Move("task", []string{a}, Dest{ProjectID: p}))
	if s.st.task(b).ProjectID != p {
		t.Error("sub-task stayed behind")
	}
	must(t)(s.Move("task", []string{c}, Dest{ProjectID: "inbox", BeforeID: b}))
	if s.st.Tasks[0].ID != c {
		t.Error("reorder failed")
	}
	r := must(t)(s.Complete([]string{a}, true, false))
	if !s.st.task(b).Done || r.Stats.Today != 1 {
		t.Error("completing a parent should finish its sub-tasks and count once")
	}
	must(t)(s.Undo())
	if s.st.task(a).Done || s.st.stats(wed).Today != 0 {
		t.Error("undo failed")
	}
	must(t)(s.Complete([]string{a}, true, false))
	must(t)(s.Complete([]string{b}, false, false))
	if s.st.task(a).Done {
		t.Error("reopening a sub-task should reopen its parent")
	}
	must(t)(s.Update("task", []string{c}, map[string]any{"due": map[string]any{"date": "2026-01-14", "rule": map[string]any{"kind": "day", "n": 1}}}))
	must(t)(s.Complete([]string{c}, true, false))
	if x := s.st.task(c); x.Done || x.Due.Date != "2026-01-15" {
		t.Errorf("recurring task: %+v", x.Due)
	}
	must(t)(s.Update("task", []string{c}, map[string]any{"due": map[string]any{"date": "2026-01-20"}}))
	if s.st.task(c).Due.Rule != nil {
		t.Error("old recurrence survived a new date")
	}
	dup := must(t)(s.Duplicate("project", p)).ID
	n := 0
	for _, x := range s.st.Tasks {
		if x.ProjectID == dup {
			n++
		}
	}
	if n != 2 {
		t.Errorf("duplicate copied %d tasks", n)
	}
	s.Close()
	again, err := Open(s.path)
	if err != nil || len(again.st.Tasks) != len(s.st.Tasks) {
		t.Error("reload lost data")
	}
	os.WriteFile(s.path, []byte("{broken"), 0o644)
	again, err = Open(s.path)
	if err != nil || again.warning == "" {
		t.Error("unreadable file wasn't set aside")
	}
	if m, _ := filepath.Glob(s.path + ".unreadable-*"); len(m) != 1 {
		t.Error("unreadable file wasn't kept")
	}
}

func TestReminders(t *testing.T) {
	s := open(t)
	now := wed
	s.now = func() time.Time { return now }
	s.Tick()
	must(t)(s.Add("task", map[string]any{"content": "call", "due": map[string]any{"date": "2026-01-14", "time": "11:00"}}))
	now = wed.Add(29 * time.Minute)
	if a, _ := s.Tick(); len(a) != 0 {
		t.Error("fired early")
	}
	now = wed.Add(31 * time.Minute)
	if a, _ := s.Tick(); len(a) != 1 {
		t.Error("didn't fire")
	}
	now = wed.Add(32 * time.Minute)
	if a, _ := s.Tick(); len(a) != 0 {
		t.Error("fired twice")
	}
}

func TestEditKeepsName(t *testing.T) {
	s := open(t)
	for _, name := range []string{"Plan monday review", "Meet fri or mon p2 @x", "call tomorrow {fri}"} {
		if r := s.ParseQuickAdd(name, "inbox", nil, name); r.Content != name || r.Due != nil || r.Priority != 0 {
			t.Errorf("%q became %q, due %v", name, r.Content, r.Due)
		}
	}
	if r := s.ParseQuickAdd("Plan monday review p1", "inbox", nil, "Plan monday review"); r.Content != "Plan monday review" || r.Priority != 1 {
		t.Errorf("newly typed token ignored: %+v", r)
	}
	r := s.ParseQuickAdd("Meeting 9am-10:30am tomorrow", "inbox", nil, "")
	if r.Content != "Meeting" || r.Due == nil || r.Due.Date != "2026-01-15" || r.Due.Time != "09:00" || r.Duration != 90 {
		t.Errorf("time range: %+v %+v", r, r.Due)
	}
	if r := s.ParseQuickAdd("Pay rent on the 1st", "inbox", nil, ""); r.Content != "Pay rent" || r.Due == nil {
		t.Errorf("%+v", r)
	}
	must(t)(s.Add("label", map[string]any{"name": "c++"}))
	if r := s.ParseQuickAdd("learn @c++", "inbox", nil, ""); r.Content != "learn" || len(r.Labels) != 1 {
		t.Errorf("symbol label: %+v", r)
	}
}

func TestReviewFixes(t *testing.T) {
	s := open(t)
	task := func(f map[string]any) string { return must(t)(s.Add("task", f)).ID }
	p := must(t)(s.Add("project", map[string]any{"name": "P"})).ID
	kid := must(t)(s.Add("project", map[string]any{"name": "Kid", "parentId": p})).ID
	a := task(map[string]any{"content": "a", "labels": []string{"one"}})
	b := task(map[string]any{"content": "b", "parentId": a, "labels": []string{"two"}})
	must(t)(s.Move("task", []string{a, b}, Dest{ProjectID: p}))
	if s.st.task(b).ParentID != a || s.st.task(b).ProjectID != p {
		t.Error("moving a family flattened it")
	}
	must(t)(s.SetLabels([]string{a, b}, []string{"three"}, nil))
	if l := s.st.task(b).Labels; len(l) != 2 || l[0] != "two" {
		t.Errorf("bulk label overwrote: %v", l)
	}
	must(t)(s.Complete([]string{a}, true, false))
	must(t)(s.Complete([]string{a}, true, false))
	must(t)(s.Undo())
	if s.st.task(a).Done {
		t.Error("a no-op used up an undo step")
	}
	must(t)(s.Update("project", []string{p}, map[string]any{"archived": true}))
	if !s.st.project(kid).Archived {
		t.Error("sub-project stranded by archiving")
	}
	must(t)(s.Update("project", []string{kid}, map[string]any{"archived": false}))
	if x := s.st.project(kid); x.Archived || x.ParentID != "" {
		t.Error("restored sub-project still sits under an archived parent")
	}
	file := filepath.Join(t.TempDir(), "x.json")
	for _, bad := range []string{`{"name":"tasks","version":"1"}`, `[]`, `{"tasks":{}}`, `{"tasks":[]}`} {
		os.WriteFile(file, []byte(bad), 0o644)
		if _, err := s.Import(file); err == nil {
			t.Errorf("imported %s", bad)
		}
	}
	n := len(s.st.Tasks)
	must(t)(s.Update("settings", nil, map[string]any{"theme": "kale"}))
	os.WriteFile(file, []byte(`{"tasks":[],"projects":[],"settings":{"theme":"dark"}}`), 0o644)
	must(t)(s.Import(file))
	if len(s.st.Tasks) != 0 || s.st.Settings.Theme != "dark" {
		t.Error("import didn't apply")
	}
	must(t)(s.Undo())
	if len(s.st.Tasks) != n || s.st.Settings.Theme != "kale" {
		t.Error("undoing an import lost settings")
	}

	now := wed
	s.now = func() time.Time { return now }
	c := task(map[string]any{"content": "c"})
	must(t)(s.Complete([]string{c}, true, false))
	now = wed.AddDate(0, 0, 3)
	d := task(map[string]any{"content": "d"})
	must(t)(s.Complete([]string{d}, true, false))
	if r := must(t)(s.Complete([]string{c}, false, false)); r.Stats.Today != 1 {
		t.Errorf("reopening an old task changed today's count to %d", r.Stats.Today)
	}
	s.Tick()
	task(map[string]any{"content": "soon", "due": map[string]any{"date": "2026-01-17", "time": "10:20"}})
	if l, err := s.RunFilter("due before: +4 hours", false); err != nil || len(l[0].IDs) != 1 {
		t.Errorf("hour filter: %v %v", l, err)
	}
	now = now.Add(21 * time.Minute)
	if x, _ := s.Tick(); len(x) != 1 {
		t.Errorf("short-notice task got %d reminders", len(x))
	}
}
