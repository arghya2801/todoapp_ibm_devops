package core

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

type m = map[string]any

func add(t *testing.T, s *Store, f m) string { t.Helper(); return must(t)(s.Add("task", f)).ID }

func old(date string) m { return m{"date": date, "time": "", "text": "", "rule": nil} }

func TestPatchesRebuildTheState(t *testing.T) {
	s := open(t)
	view := s.Load()
	rng := rand.New(rand.NewSource(7))
	var ids []string
	p := must(t)(s.Add("project", m{"name": "P"})).ID
	view = s.Load()
	pick := func() string { return ids[rng.Intn(len(ids))] }
	for i := range 1500 {
		var r Result
		var err error
		op := rng.Intn(12)
		if len(ids) < 5 {
			op = 0
		}
		switch op {
		case 0, 1:
			r, err = s.Add("task", m{"content": fmt.Sprint("n", i), "top": i%3 == 0, "labels": []string{fmt.Sprint("l", i%4)}})
		case 2:
			r, err = s.Update("task", []string{pick(), pick()}, m{"priority": 1 + i%4, "collapsed": i%2 == 0})
		case 3:
			r, err = s.Move("task", []string{pick()}, Dest{ProjectID: "inbox", BeforeID: pick()})
		case 4:
			r, err = s.Move("task", []string{pick()}, Dest{ProjectID: p, ParentID: pick()})
		case 5:
			r, err = s.Complete([]string{pick(), pick()}, i%2 == 0, false)
		case 6:
			r, err = s.Remove("task", []string{pick()})
		case 7:
			r, err = s.Duplicate("task", pick())
		case 8:
			r, err = s.Update("task", []string{pick()}, m{"collapsed": i%2 == 0})
		case 9:
			r, err = s.SetView("today", ViewOpts{Priority: i})
		default:
			r, err = s.Undo()
		}
		if err != nil {
			continue
		}
		if r.Patch.Base != view.Rev {
			t.Fatalf("step %d: patch is for %d, the view is at %d", i, r.Patch.Base, view.Rev)
		}
		next := r.State
		next.Tasks, next.Activity = view.State.Tasks, view.State.Activity
		r.Patch.apply(&next)
		view.State, view.Rev = next, r.Rev
		if !reflect.DeepEqual(next, s.Load().State) {
			t.Fatalf("step %d, op %d: the patched view differs from the store", i, op)
		}
		ids = nil
		for _, x := range next.Tasks {
			ids = append(ids, x.ID)
		}
	}
}

func TestUndoGoesAllTheWayBack(t *testing.T) {
	s := open(t)
	a := add(t, s, m{"content": "a", "due": m{"date": "2026-01-14", "time": "", "text": "every day", "rule": m{"kind": "day", "n": 1}}})
	b := add(t, s, m{"content": "b", "parentId": a})
	start, _ := json.Marshal(s.Load().State)
	must(t)(s.Complete([]string{a, b}, true, false))
	must(t)(s.Update("task", []string{b}, m{"labels": []string{"x"}}))
	must(t)(s.Move("task", []string{b}, Dest{ProjectID: "inbox", BeforeID: a}))
	must(t)(s.Remove("task", []string{a}))
	for range 4 {
		must(t)(s.Undo())
	}
	if end, _ := json.Marshal(s.Load().State); string(end) != string(start) {
		t.Errorf("undo ended at\n%s\nwant\n%s", end, start)
	}
}

func TestChangesReachTheDisk(t *testing.T) {
	s := open(t)
	id := add(t, s, m{"content": "a"})
	for i := range 40 {
		must(t)(s.Update("task", []string{id}, m{"content": fmt.Sprint("v", i)}))
	}
	s.Close()
	again, err := Open(s.path)
	if err != nil || again.st.task(id).Content != "v39" {
		t.Error("the last change was lost", err)
	}

	bad := make(chan error, 9)
	s.Failed = func(err error) { bad <- err }
	os.Remove(s.path)
	os.Mkdir(s.path, 0o755)
	os.WriteFile(filepath.Join(s.path, "x"), nil, 0o644)
	must(t)(s.Update("task", []string{id}, m{"content": "kept"}))
	select {
	case <-bad:
	case <-time.After(5 * time.Second):
		t.Fatal("nobody was told that saving failed")
	}
	os.RemoveAll(s.path)
	s.Tick()
	s.Close()
	if again, err = Open(s.path); err != nil || again.st.task(id).Content != "kept" {
		t.Error("the change wasn't saved once the disk worked again", err)
	}
}

func TestSwarmStore(t *testing.T) {
	s := open(t)
	home := must(t)(s.Add("label", m{"name": "home"})).ID
	work := must(t)(s.Add("project", m{"name": "Work"})).ID
	sub := must(t)(s.Add("project", m{"name": "Sub", "parentId": work})).ID
	add(t, s, m{"content": "a", "labels": []string{"home"}, "projectId": sub})
	f := must(t)(s.Add("filter", m{"name": "F", "query": "@home & ##Work"})).ID
	must(t)(s.Update("label", []string{home}, m{"name": "house"}))
	must(t)(s.Update("project", []string{work}, m{"name": "Job & co"}))
	if r, err := s.RunFilter(s.st.Filters[0].Query, false); err != nil || len(r[0].IDs) != 1 {
		t.Errorf("renaming broke the filter %q: %v", s.st.Filters[0].Query, err)
	}
	must(t)(s.Update("settings", nil, m{"home": "project/" + work}))
	twin := must(t)(s.Duplicate("project", work)).ID
	if n := len(s.st.projectsUnder([]string{twin})); n != 2 || len(s.st.Tasks) != 2 {
		t.Error("duplicating a project left its sub-project behind", n, len(s.st.Tasks))
	}
	must(t)(s.Remove("project", []string{work}))
	if s.st.Settings.Home != "today" {
		t.Error("the start page points at a deleted project")
	}
	if _, err := s.Update("filter", []string{f}, m{"favorite": true}); err != nil {
		t.Error("can't star a filter whose project is gone:", err)
	}

	a := add(t, s, m{"content": "a"})
	if r := must(t)(s.Update("task", []string{a}, m{"due": nil})); r.Changed {
		t.Error("a no-op says it changed something")
	}
	if r := must(t)(s.Update("task", []string{a}, m{"priority": 1})); !r.Changed {
		t.Error("a change says nothing happened")
	}
	must(t)(s.Update("task", []string{a}, m{"collapsed": true}))
	add(t, s, m{"content": "late", "due": old("2026-01-01")})
	s.Tick()
	must(t)(s.Undo())
	must(t)(s.Undo())
	if !s.st.task(a).Collapsed {
		t.Error("undo unfolded a task")
	}
	if last := s.st.Activity[len(s.st.Activity)-1]; last.Type != "overdue" {
		t.Error("undo removed the overdue entry")
	}

	arch := must(t)(s.Add("project", m{"name": "Old"})).ID
	add(t, s, m{"content": "x", "projectId": arch, "due": old("2026-01-01")})
	must(t)(s.Update("project", []string{arch}, m{"archived": true}))
	s.st.LastPenalty = ""
	n := len(s.st.Activity)
	s.Tick()
	if len(s.st.Activity) != n {
		t.Error("an archived task cost karma")
	}
}

func TestKarmaAdds(t *testing.T) {
	s := open(t)
	p := add(t, s, m{"content": "P"})
	c := add(t, s, m{"content": "C", "parentId": p})
	must(t)(s.Update("settings", nil, m{"vacation": true}))
	start := s.Load().Stats.Karma
	for _, x := range []struct {
		id   string
		done bool
	}{{c, true}, {c, false}, {p, true}, {c, false}, {p, true}, {p, false}, {p, false}} {
		must(t)(s.Complete([]string{x.id}, x.done, false))
	}
	if k := s.Load().Stats.Karma; k < start || k > start+3 {
		t.Errorf("karma went from %d to %d", start, k)
	}

	st := newState()
	st.Settings.DailyGoal, st.Settings.DaysOff = 1, nil
	for _, d := range []string{"2026-01-05", "2026-01-06", "2026-01-10"} {
		st.Activity = append(st.Activity, Activity{Type: "completed", At: d + "T10:00:00", TaskID: d})
	}
	if x := st.stats(wed); x.BestStreak != 2 {
		t.Error("streak without a break is", x.BestStreak)
	}
	st.Breaks = []Break{{"2026-01-07", "2026-01-09"}}
	if x := st.stats(wed); x.BestStreak != 3 {
		t.Error("a finished vacation should still protect the streak, got", x.BestStreak)
	}
	st.Breaks = []Break{{From: "2026-01-14"}}
	if x := st.stats(wed); x.BestStreak != 2 {
		t.Error("starting a vacation rewrote an old streak, got", x.BestStreak)
	}
}

func TestSwarmText(t *testing.T) {
	s := open(t)
	begin := time.Now()
	for _, in := range []string{"today for\t1h", "today\nfor 1h", "every day for\t1h", "every minute starting 0001-01-01", "x !9223372036854775807 h"} {
		for _, r := range s.ParseQuickAdd(in, "inbox", nil, "").Reminders {
			t.Errorf("%q made the reminder %v", in, r)
		}
	}
	if d := time.Since(begin); d > 2*time.Second {
		t.Error("parsing took", d)
	}
	for in, dated := range map[string]bool{"Buy sun cream": false, "I sat down with Bob": false, "They wed in June": false, "Lunch sun": true, "Call bob sun at 5pm": true, "Water plants every other weekend": true} {
		if got := s.ParseQuickAdd(in, "inbox", nil, "").Due != nil; got != dated {
			t.Errorf("%q: has a date = %v", in, got)
		}
	}
	r, _ := Parser{Now: wed}.ParseDate("every! monday")
	if d := r.Due.Advance(wed); d.Date != "2026-01-26" {
		t.Error("every! monday, done early, stayed on", d.Date)
	}
	s.st.Projects = []Project{{ID: "w", Name: "Work"}}
	s.st.Tasks = []Task{{ID: "a", Content: "Größe Report", ProjectID: "w", CreatedAt: "2025-12-01T09:00:00"}}
	for _, q := range []string{"created: Dec 1", "## Work", "# work", "search: REPORT", "search: gr*rep"} {
		if l, err := s.RunFilter(q, false); err != nil || len(l[0].IDs) != 1 {
			t.Errorf("%q: %v %v", q, l, err)
		}
	}
}
