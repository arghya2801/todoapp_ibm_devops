package core

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

const stamp = "2006-01-02T15:04:05"

type Reminder struct {
	At     string `json:"at"`
	Before int    `json:"before"`
}

type Comment struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	At   string `json:"at"`
}

type Task struct {
	ID          string     `json:"id"`
	Content     string     `json:"content"`
	Description string     `json:"description"`
	ProjectID   string     `json:"projectId"`
	SectionID   string     `json:"sectionId"`
	ParentID    string     `json:"parentId"`
	Labels      []string   `json:"labels"`
	Priority    int        `json:"priority"`
	Due         *Due       `json:"due"`
	Duration    int        `json:"duration"`
	Deadline    string     `json:"deadline"`
	Reminders   []Reminder `json:"reminders"`
	Comments    []Comment  `json:"comments"`
	Collapsed   bool       `json:"collapsed"`
	Done        bool       `json:"done"`
	DoneAt      string     `json:"doneAt"`
	CreatedAt   string     `json:"createdAt"`
	DueSetAt    string     `json:"dueSetAt"`
}

type Project struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Color       string `json:"color"`
	ParentID    string `json:"parentId"`
	Favorite    bool   `json:"favorite"`
	Archived    bool   `json:"archived"`
	Collapsed   bool   `json:"collapsed"`
}

type Section struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	Name      string `json:"name"`
	Collapsed bool   `json:"collapsed"`
}

type Label struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Color    string `json:"color"`
	Favorite bool   `json:"favorite"`
}

type Filter struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Query    string `json:"query"`
	Color    string `json:"color"`
	Favorite bool   `json:"favorite"`
}

type Activity struct {
	Type      string `json:"type"`
	At        string `json:"at"`
	TaskID    string `json:"taskId"`
	Content   string `json:"content"`
	ProjectID string `json:"projectId"`
	Karma     int    `json:"karma"`
}

type ViewOpts struct {
	Layout   string `json:"layout"`
	Group    string `json:"group"`
	Sort     string `json:"sort"`
	Desc     bool   `json:"desc"`
	ShowDone bool   `json:"showDone"`
	Priority int    `json:"priority"`
	Label    string `json:"label"`
}

type Settings struct {
	Name          string `json:"name"`
	Theme         string `json:"theme"`
	Home          string `json:"home"`
	DMY           bool   `json:"dmy"`
	Time24        bool   `json:"time24"`
	WeekStart     int    `json:"weekStart"`
	DailyGoal     int    `json:"dailyGoal"`
	WeeklyGoal    int    `json:"weeklyGoal"`
	DaysOff       []int  `json:"daysOff"`
	Vacation      bool   `json:"vacation"`
	Karma         bool   `json:"karma"`
	Notify        bool   `json:"notify"`
	AutoReminder  int    `json:"autoReminder"`
	SidebarHidden bool   `json:"sidebarHidden"`
	Background    bool   `json:"background"`
}

type Break struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type State struct {
	Tasks       []Task              `json:"tasks"`
	Projects    []Project           `json:"projects"`
	Sections    []Section           `json:"sections"`
	Labels      []Label             `json:"labels"`
	Filters     []Filter            `json:"filters"`
	Activity    []Activity          `json:"activity"`
	Views       map[string]ViewOpts `json:"views"`
	Settings    Settings            `json:"settings"`
	Breaks      []Break             `json:"breaks"`
	LastCheck   string              `json:"lastCheck"`
	LastPenalty string              `json:"lastPenalty"`
}

type Result struct {
	State   State  `json:"state"`
	Patch   *Patch `json:"patch"`
	Rev     int    `json:"rev"`
	Stats   Stats  `json:"stats"`
	ID      string `json:"id"`
	Warning string `json:"warning"`
	CanUndo bool   `json:"canUndo"`
	Changed bool   `json:"changed"`
}

type step struct {
	patch Patch
	rest  State
	full  bool
}

type Patch struct {
	Base     int        `json:"base"`
	Tasks    []Task     `json:"tasks"`
	At       int        `json:"at"`
	Drop     int        `json:"drop"`
	IDs      []string   `json:"ids"`
	Keep     int        `json:"keep"`
	Activity []Activity `json:"activity"`
}

func diff(a, b *State) Patch {
	p := Patch{Tasks: []Task{}, IDs: []string{}, Activity: []Activity{}}
	x, y := a.Tasks, b.Tasks
	pair := func(i, j int) {
		if !reflect.DeepEqual(&x[i], &y[j]) {
			p.Tasks = append(p.Tasks, y[j])
		}
	}
	n := min(len(x), len(y))
	for p.At < n && x[p.At].ID == y[p.At].ID {
		pair(p.At, p.At)
		p.At++
	}
	i, j := len(x), len(y)
	for i > p.At && j > p.At && x[i-1].ID == y[j-1].ID {
		i, j = i-1, j-1
		pair(i, j)
	}
	p.Drop = i - p.At
	was := map[string]int{}
	for k := p.At; k < i; k++ {
		was[x[k].ID] = k
	}
	for k := p.At; k < j; k++ {
		p.IDs = append(p.IDs, y[k].ID)
		if o, ok := was[y[k].ID]; ok {
			pair(o, k)
		} else {
			p.Tasks = append(p.Tasks, y[k])
		}
	}
	for p.Keep < min(len(a.Activity), len(b.Activity)) && a.Activity[p.Keep] == b.Activity[p.Keep] {
		p.Keep++
	}
	p.Activity = append(p.Activity, b.Activity[p.Keep:]...)
	return p
}

func (p *Patch) apply(st *State) {
	fresh := map[string]Task{}
	for _, t := range p.Tasks {
		fresh[t.ID] = t
	}
	old := map[string]Task{}
	for i, t := range st.Tasks {
		if n, ok := fresh[t.ID]; ok {
			st.Tasks[i] = n
		}
		if i >= p.At && i < p.At+p.Drop {
			old[t.ID] = st.Tasks[i]
		}
	}
	mid := make([]Task, len(p.IDs))
	for i, id := range p.IDs {
		if t, ok := fresh[id]; ok {
			mid[i] = t
		} else {
			mid[i] = old[id]
		}
	}
	st.Tasks = slices.Replace(st.Tasks, p.At, p.At+p.Drop, mid...)
	st.Activity = append(slices.Clip(st.Activity[:p.Keep]), p.Activity...)
}

func (p *Patch) empty() bool {
	return len(p.Tasks)+p.Drop+len(p.IDs)+len(p.Activity) == 0
}

func (st *State) rest() State {
	out := *st
	out.Tasks, out.Activity = nil, nil
	return out.copy()
}

type Store struct {
	mu      sync.Mutex
	st      State
	path    string
	undo    []step
	rev     int
	idle    *sync.Cond
	dirty   bool
	writing bool
	Failed  func(error)
	warning string
	now     func() time.Time
}

func newState() State {
	return State{
		Views:    map[string]ViewOpts{},
		Settings: Settings{Theme: "system", Home: "today", WeekStart: 1, DailyGoal: 5, WeeklyGoal: 30, DaysOff: []int{0, 6}, Karma: true, Notify: true, AutoReminder: 30},
	}
}

func newID() string { return rand.Text()[:12] }

func Open(path string) (*Store, error) {
	s := &Store{path: path, st: newState(), now: time.Now}
	s.idle = sync.NewCond(&s.mu)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	b, err := os.ReadFile(path)
	switch {
	case errors.Is(err, os.ErrNotExist):
	case err != nil:
		return nil, err
	default:
		if err := json.Unmarshal(b, &s.st); err != nil {
			bad := fmt.Sprintf("%s.unreadable-%d", path, time.Now().Unix())
			if err := os.Rename(path, bad); err != nil {
				return nil, err
			}
			s.st = newState()
			s.warning = "Your data file couldn't be read, so this is an empty list. The old file is saved at " + bad
		}
	}
	s.st.fix()
	if len(b) > 0 && s.warning == "" {
		if err := s.dailyBackup(b); err != nil {
			s.warning = "Today's automatic backup couldn't be saved: " + err.Error()
		}
	}
	return s, nil
}

func (s *Store) BackupDir() string { return filepath.Join(filepath.Dir(s.path), "backups") }

func (s *Store) dailyBackup(b []byte) error {
	dir := s.BackupDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	file := filepath.Join(dir, "tasks-"+time.Now().Format(dateFmt)+".json")
	if _, err := os.Stat(file); err == nil {
		return nil
	}
	if err := writeFile(file, b); err != nil {
		return err
	}
	old, _ := filepath.Glob(filepath.Join(dir, "tasks-????-??-??.json"))
	for len(old) > 14 {
		os.Remove(old[0])
		old = old[1:]
	}
	return nil
}

func (s *Store) save() error {
	b, err := json.Marshal(s.st)
	if err != nil {
		return err
	}
	return writeFile(s.path, b)
}

func (s *Store) later() {
	s.dirty = true
	if !s.writing {
		s.writing = true
		go s.write()
	}
}

func (s *Store) write() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for s.dirty {
		s.dirty = false
		st := s.st.copy()
		s.mu.Unlock()
		b, err := json.Marshal(st)
		if err == nil {
			err = writeFile(s.path, b)
		}
		s.mu.Lock()
		if err != nil {
			s.dirty = true
			if s.Failed != nil {
				go s.Failed(err)
			}
			break
		}
	}
	s.writing = false
	s.idle.Broadcast()
}

func writeFile(path string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".tasks-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	err = os.Rename(f.Name(), path)
	for i := 0; err != nil && i < 10; i++ {
		time.Sleep(20 * time.Millisecond)
		err = os.Rename(f.Name(), path)
	}
	return err
}

func clone[T any](v T) T {
	var out T
	b, _ := json.Marshal(v)
	json.Unmarshal(b, &out)
	return out
}

func (st *State) copy() State {
	out := *st
	out.Tasks = slices.Clone(st.Tasks)
	for i := range out.Tasks {
		t := &out.Tasks[i]
		t.Labels, t.Reminders = slices.Clone(t.Labels), slices.Clone(t.Reminders)
		if t.Due != nil {
			d := *t.Due
			if d.Rule != nil {
				r := *d.Rule
				d.Rule = &r
			}
			t.Due = &d
		}
	}
	out.Projects, out.Sections = slices.Clone(st.Projects), slices.Clone(st.Sections)
	out.Labels, out.Filters = slices.Clone(st.Labels), slices.Clone(st.Filters)
	out.Activity = slices.Clip(st.Activity)
	out.Views, out.Breaks = maps.Clone(st.Views), slices.Clone(st.Breaks)
	return out
}

func (s *Store) result(id string) Result {
	return Result{State: s.st.copy(), Stats: s.st.stats(s.now()), ID: id, Warning: s.warning, CanUndo: len(s.undo) > 0, Rev: s.rev}
}

func (s *Store) patchResult(id string, p Patch, changed bool) Result {
	p.Base = s.rev
	s.rev++
	q := State{Tasks: p.Tasks}
	p.Tasks = q.copy().Tasks
	return Result{State: s.st.rest(), Patch: &p, Rev: s.rev, Stats: s.st.stats(s.now()), ID: id, Warning: s.warning, CanUndo: len(s.undo) > 0, Changed: changed}
}

func (s *Store) do(undoable bool, fn func(*State) (string, error)) (Result, error) {
	return s.change(undoable, false, fn)
}

func (s *Store) change(undoable, full bool, fn func(*State) (string, error)) (Result, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	before := s.st.copy()
	id, err := fn(&s.st)
	if err != nil {
		s.st = before
		return Result{}, err
	}
	s.st.fix()
	p, was := diff(&before, &s.st), before.rest()
	if p.empty() && p.Keep == len(before.Activity) && reflect.DeepEqual(was, s.st.rest()) {
		return s.patchResult(id, p, false), nil
	}
	s.later()
	if undoable {
		s.undo = append(s.undo, step{diff(&s.st, &before), was, full})
		if len(s.undo) > 50 {
			s.undo = slices.Delete(s.undo, 0, 1)
		}
	}
	return s.patchResult(id, p, true), nil
}

func (s *Store) Load() Result {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.result("")
}

func (s *Store) Undo() (Result, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.undo) == 0 {
		return Result{}, errors.New("nothing to undo")
	}
	cur, last := s.st.copy(), s.undo[len(s.undo)-1]
	last.patch.apply(&s.st)
	s.st.Projects, s.st.Sections, s.st.Labels, s.st.Filters = last.rest.Projects, last.rest.Sections, last.rest.Labels, last.rest.Filters
	if last.full {
		s.st.Settings, s.st.Views, s.st.Breaks = last.rest.Settings, last.rest.Views, last.rest.Breaks
	} else {
		s.st.keep(&cur)
	}
	s.st.fix()
	s.later()
	s.undo = s.undo[:len(s.undo)-1]
	return s.patchResult("", diff(&cur, &s.st), true), nil
}

func (st *State) keep(cur *State) {
	for _, a := range cur.Activity[min(len(st.Activity), len(cur.Activity)):] {
		if a.Type == "overdue" {
			st.Activity = append(st.Activity, a)
		}
	}
	fold := map[string]bool{}
	for _, x := range cur.Tasks {
		fold[x.ID] = x.Collapsed
	}
	for _, x := range cur.Projects {
		fold[x.ID] = x.Collapsed
	}
	for _, x := range cur.Sections {
		fold[x.ID] = x.Collapsed
	}
	put := func(id string, v *bool) {
		if now, ok := fold[id]; ok {
			*v = now
		}
	}
	for i := range st.Tasks {
		put(st.Tasks[i].ID, &st.Tasks[i].Collapsed)
	}
	for i := range st.Projects {
		put(st.Projects[i].ID, &st.Projects[i].Collapsed)
	}
	for i := range st.Sections {
		put(st.Sections[i].ID, &st.Sections[i].Collapsed)
	}
}

func (t *Task) when() string {
	if t.Due == nil {
		return ""
	}
	return t.Due.Date + t.Due.Time
}

func (st *State) task(id string) *Task {
	for i := range st.Tasks {
		if st.Tasks[i].ID == id {
			return &st.Tasks[i]
		}
	}
	return nil
}

func (st *State) project(id string) *Project {
	for i := range st.Projects {
		if st.Projects[i].ID == id {
			return &st.Projects[i]
		}
	}
	return nil
}

func (st *State) under(ids []string) map[string]bool {
	set := map[string]bool{}
	for _, id := range ids {
		set[id] = true
	}
	for grew := true; grew; {
		grew = false
		for _, t := range st.Tasks {
			if !set[t.ID] && t.ParentID != "" && set[t.ParentID] {
				set[t.ID], grew = true, true
			}
		}
	}
	return set
}

func (st *State) projectsUnder(ids []string) map[string]bool {
	set := map[string]bool{}
	for _, id := range ids {
		set[id] = true
	}
	for grew := true; grew; {
		grew = false
		for _, p := range st.Projects {
			if !set[p.ID] && p.ParentID != "" && set[p.ParentID] {
				set[p.ID], grew = true, true
			}
		}
	}
	return set
}

func breakCycles(parent map[string]string) {
	for id := range parent {
		if parent[id] == "" {
			continue
		}
		seen := map[string]bool{id: true}
		for p := parent[id]; p != ""; p = parent[p] {
			if seen[p] {
				parent[id] = ""
				break
			}
			seen[p] = true
		}
	}
}

func (st *State) fix() {
	nz := func() {
		if st.Tasks == nil {
			st.Tasks = []Task{}
		}
		if st.Projects == nil {
			st.Projects = []Project{}
		}
		if st.Sections == nil {
			st.Sections = []Section{}
		}
		if st.Labels == nil {
			st.Labels = []Label{}
		}
		if st.Filters == nil {
			st.Filters = []Filter{}
		}
		if st.Activity == nil {
			st.Activity = []Activity{}
		}
		if st.Views == nil {
			st.Views = map[string]ViewOpts{}
		}
		if st.Settings.DaysOff == nil {
			st.Settings.DaysOff = []int{}
		}
	}
	nz()
	pp := map[string]string{}
	for _, p := range st.Projects {
		pp[p.ID] = p.ParentID
	}
	for id, parent := range pp {
		if _, ok := pp[parent]; !ok {
			pp[id] = ""
		}
	}
	breakCycles(pp)
	if id, ok := strings.CutPrefix(st.Settings.Home, "project/"); ok {
		if _, ok := pp[id]; !ok {
			st.Settings.Home = "today"
		}
	}
	for i := range st.Projects {
		st.Projects[i].ParentID = pp[st.Projects[i].ID]
	}
	sections := map[string]string{}
	for i := range st.Sections {
		if _, ok := pp[st.Sections[i].ProjectID]; !ok {
			st.Sections[i].ProjectID = "inbox"
		}
		sections[st.Sections[i].ID] = st.Sections[i].ProjectID
	}
	labels := map[string]string{}
	for _, l := range st.Labels {
		labels[strings.ToLower(l.Name)] = l.Name
	}
	tp := map[string]string{}
	for _, t := range st.Tasks {
		tp[t.ID] = t.ParentID
	}
	for id, parent := range tp {
		if _, ok := tp[parent]; !ok {
			tp[id] = ""
		}
	}
	breakCycles(tp)
	index := map[string]int{}
	for i := range st.Tasks {
		index[st.Tasks[i].ID] = i
	}
	for i := range st.Tasks {
		t := &st.Tasks[i]
		t.ParentID = tp[t.ID]
		root := i
		for st.Tasks[root].ParentID != "" && tp[st.Tasks[root].ID] != "" {
			root = index[tp[st.Tasks[root].ID]]
		}
		if root != i {
			t.ProjectID, t.SectionID = st.Tasks[root].ProjectID, st.Tasks[root].SectionID
		}
		if _, ok := pp[t.ProjectID]; !ok {
			t.ProjectID = "inbox"
		}
		if t.SectionID != "" && sections[t.SectionID] != t.ProjectID {
			t.SectionID = ""
		}
		if t.Priority < 1 || t.Priority > 4 {
			t.Priority = 4
		}
		kept := []string{}
		for _, l := range t.Labels {
			l = strings.TrimSpace(strings.TrimPrefix(l, "@"))
			k := strings.ToLower(l)
			if l == "" || slices.Contains(kept, labels[k]) {
				continue
			}
			if _, ok := labels[k]; !ok {
				labels[k] = l
				st.Labels = append(st.Labels, Label{ID: newID(), Name: l, Color: "charcoal"})
			}
			kept = append(kept, labels[k])
		}
		t.Labels = kept
		if t.Reminders == nil {
			t.Reminders = []Reminder{}
		}
		if t.Comments == nil {
			t.Comments = []Comment{}
		}
	}
}

func (st *State) checkTask(t *Task) error {
	t.Content = strings.TrimSpace(t.Content)
	if t.Content == "" {
		return errors.New("a task needs a name")
	}
	if t.Due != nil {
		if _, err := time.Parse(dateFmt, t.Due.Date); err != nil {
			return fmt.Errorf("%q isn't a valid date", t.Due.Date)
		}
		if t.Due.Time != "" {
			if _, err := time.Parse(timeFmt, t.Due.Time); err != nil {
				return fmt.Errorf("%q isn't a valid time", t.Due.Time)
			}
		}
	}
	if t.Deadline != "" {
		if _, err := time.Parse(dateFmt, t.Deadline); err != nil {
			return fmt.Errorf("%q isn't a valid deadline", t.Deadline)
		}
	}
	return nil
}

func patched[T any](v T, patch map[string]any) (T, error) {
	var out T
	b, err := json.Marshal(v)
	if err != nil {
		return out, err
	}
	m := map[string]any{}
	json.Unmarshal(b, &m)
	for k, x := range patch {
		if k != "id" {
			m[k] = x
		}
	}
	if b, err = json.Marshal(m); err != nil {
		return out, err
	}
	err = json.Unmarshal(b, &out)
	return out, err
}

func (st *State) log(now time.Time, kind string, t *Task, karma int) {
	if !st.Settings.Karma {
		karma = 0
	}
	a := Activity{Type: kind, At: now.Format(stamp), Karma: karma}
	if t != nil {
		a.TaskID, a.Content, a.ProjectID = t.ID, t.Content, t.ProjectID
	}
	st.Activity = append(st.Activity, a)
}

func cleanName(kind, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", fmt.Errorf("the %s needs a name", kind)
	}
	return name, nil
}

func (st *State) nameFree(name, id string) error {
	for _, l := range st.Labels {
		if l.ID != id && strings.EqualFold(l.Name, name) {
			return fmt.Errorf("you already have a label called %s", l.Name)
		}
	}
	return nil
}

var (
	escName   = strings.NewReplacer(`\`, `\\`, "&", `\&`, "|", `\|`, "!", `\!`, "(", `\(`, ")", `\)`, ",", `\,`, "*", `\*`)
	joinQuery = strings.NewReplacer("! ", "!", "( ", "(", " )", ")", " ,", ",")
)

func (st *State) renameRefs(sigil, old, name string) {
	if old == name {
		return
	}
	for i := range st.Filters {
		toks, hit := splitQuery(st.Filters[i].Query), false
		for j, t := range toks {
			for _, s := range []string{sigil + sigil, sigil} {
				if strings.EqualFold(t, s+escName.Replace(old)) {
					toks[j], hit = s+escName.Replace(name), true
					break
				}
			}
		}
		if hit {
			st.Filters[i].Query = joinQuery.Replace(strings.Join(toks, " "))
		}
	}
}

func labelName(s string) string {
	return strings.Join(strings.Fields(strings.TrimPrefix(s, "@")), "_")
}

func (s *Store) addTask(st *State, fields map[string]any) (string, error) {
	t, err := patched(Task{ProjectID: "inbox", Priority: 4}, fields)
	if err != nil {
		return "", err
	}
	now := s.now()
	t.ID, t.Done, t.DoneAt, t.CreatedAt = newID(), false, "", now.Format(stamp)
	t.DueSetAt = t.CreatedAt
	if err := st.checkTask(&t); err != nil {
		return "", err
	}
	if fields["top"] == true {
		st.Tasks = append([]Task{t}, st.Tasks...)
	} else {
		st.Tasks = append(st.Tasks, t)
	}
	k := 1
	if len(t.Labels) > 0 || len(t.Reminders) > 0 || t.Due != nil && t.Due.Rule != nil {
		k = 2
	}
	st.log(now, "added", &t, k)
	return t.ID, nil
}

func (s *Store) AddTasks(list []map[string]any) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		for _, fields := range list {
			if _, err := s.addTask(st, fields); err != nil {
				return "", err
			}
		}
		return "", nil
	})
}

func (s *Store) SetLabels(ids, add, remove []string) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		for _, id := range ids {
			t := st.task(id)
			if t == nil {
				return "", errors.New("that task no longer exists")
			}
			t.Labels = append(slices.DeleteFunc(t.Labels, func(n string) bool { return slices.Contains(remove, n) }), add...)
		}
		return "", nil
	})
}

func (s *Store) Add(kind string, fields map[string]any) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		id := newID()
		var err error
		switch kind {
		case "task":
			return s.addTask(st, fields)
		case "project":
			var p Project
			if p, err = patched(Project{Color: "charcoal"}, fields); err != nil {
				return "", err
			}
			p.ID = id
			if p.Name, err = cleanName(kind, p.Name); err != nil {
				return "", err
			}
			st.Projects = append(st.Projects, p)
		case "section":
			var x Section
			if x, err = patched(x, fields); err != nil {
				return "", err
			}
			x.ID = id
			if x.Name, err = cleanName(kind, x.Name); err != nil {
				return "", err
			}
			st.Sections = append(st.Sections, x)
		case "label":
			var l Label
			if l, err = patched(Label{Color: "charcoal"}, fields); err != nil {
				return "", err
			}
			l.ID = id
			if l.Name, err = cleanName(kind, labelName(l.Name)); err != nil {
				return "", err
			}
			if err = st.nameFree(l.Name, id); err != nil {
				return "", err
			}
			st.Labels = append(st.Labels, l)
		case "filter":
			var f Filter
			if f, err = patched(Filter{Color: "charcoal"}, fields); err != nil {
				return "", err
			}
			f.ID = id
			if f.Name, err = cleanName(kind, f.Name); err != nil {
				return "", err
			}
			if _, err = runFilter(s.parser(), st, f.Query, false); err != nil {
				return "", err
			}
			st.Filters = append(st.Filters, f)
		default:
			return "", fmt.Errorf("unknown kind %q", kind)
		}
		return id, nil
	})
}

func find[T any](list []T, id func(T) string, want string) (int, error) {
	i := slices.IndexFunc(list, func(x T) bool { return id(x) == want })
	if i < 0 {
		return 0, errors.New("that item no longer exists")
	}
	return i, nil
}

func projectID(p Project) string { return p.ID }
func sectionID(x Section) string { return x.ID }
func labelID(l Label) string     { return l.ID }
func filterID(f Filter) string   { return f.ID }
func taskID(t Task) string       { return t.ID }

func (s *Store) Update(kind string, ids []string, patch map[string]any) (Result, error) {
	_, fold := patch["collapsed"]
	quiet := kind == "settings" || (fold && len(patch) == 1)
	return s.do(!quiet, func(st *State) (string, error) {
		if kind == "settings" {
			x, err := patched(st.Settings, patch)
			x.DailyGoal, x.WeeklyGoal = max(x.DailyGoal, 0), max(x.WeeklyGoal, 0)
			today := s.now().Format(dateFmt)
			if x.Vacation && !st.Settings.Vacation {
				st.Breaks = append(st.Breaks, Break{From: today})
			} else if n := len(st.Breaks); n > 0 && !x.Vacation && st.Settings.Vacation {
				st.Breaks[n-1].To = today
			}
			st.Settings = x
			return "", err
		}
		for _, id := range ids {
			if err := s.updateOne(st, kind, id, patch); err != nil {
				return "", err
			}
		}
		return "", nil
	})
}

func (s *Store) updateOne(st *State, kind, id string, patch map[string]any) error {
	switch kind {
	case "task":
		i, err := find(st.Tasks, taskID, id)
		if err != nil {
			return err
		}
		t, err := patched(st.Tasks[i], patch)
		if err != nil {
			return err
		}
		if err := st.checkTask(&t); err != nil {
			return err
		}
		old := st.Tasks[i]
		if t.ProjectID != old.ProjectID || t.SectionID != old.SectionID {
			if old.ParentID == t.ParentID {
				t.ParentID = ""
			}
		}
		t.Done, t.DoneAt, t.CreatedAt = old.Done, old.DoneAt, old.CreatedAt
		if t.when() != old.when() {
			t.DueSetAt = s.now().Format(stamp)
		}
		st.Tasks[i] = t
	case "project":
		i, err := find(st.Projects, projectID, id)
		if err != nil {
			return err
		}
		p, err := patched(st.Projects[i], patch)
		if err != nil {
			return err
		}
		if p.Name, err = cleanName(kind, p.Name); err != nil {
			return err
		}
		if was := st.Projects[i].Archived; was != p.Archived {
			for id := range st.projectsUnder([]string{p.ID}) {
				st.project(id).Archived = p.Archived
			}
			if up := st.project(p.ParentID); up != nil && up.Archived && !p.Archived {
				p.ParentID = ""
			}
		}
		st.renameRefs("#", st.Projects[i].Name, p.Name)
		st.Projects[i] = p
	case "section":
		i, err := find(st.Sections, sectionID, id)
		if err != nil {
			return err
		}
		x, err := patched(st.Sections[i], patch)
		if err != nil {
			return err
		}
		if x.Name, err = cleanName(kind, x.Name); err != nil {
			return err
		}
		for j := range st.Tasks {
			if st.Tasks[j].SectionID == id {
				st.Tasks[j].ProjectID = x.ProjectID
			}
		}
		st.renameRefs("/", st.Sections[i].Name, x.Name)
		st.Sections[i] = x
	case "label":
		i, err := find(st.Labels, labelID, id)
		if err != nil {
			return err
		}
		l, err := patched(st.Labels[i], patch)
		if err != nil {
			return err
		}
		if l.Name, err = cleanName(kind, labelName(l.Name)); err != nil {
			return err
		}
		if err := st.nameFree(l.Name, id); err != nil {
			return err
		}
		old := st.Labels[i].Name
		for j := range st.Tasks {
			for k, n := range st.Tasks[j].Labels {
				if n == old {
					st.Tasks[j].Labels[k] = l.Name
				}
			}
		}
		st.renameRefs("@", old, l.Name)
		st.Labels[i] = l
	case "filter":
		i, err := find(st.Filters, filterID, id)
		if err != nil {
			return err
		}
		f, err := patched(st.Filters[i], patch)
		if err != nil {
			return err
		}
		if f.Name, err = cleanName(kind, f.Name); err != nil {
			return err
		}
		if f.Query != st.Filters[i].Query {
			if _, err := runFilter(s.parser(), st, f.Query, false); err != nil {
				return err
			}
		}
		st.Filters[i] = f
	default:
		return fmt.Errorf("unknown kind %q", kind)
	}
	return nil
}

func (s *Store) Remove(kind string, ids []string) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		gone := map[string]bool{}
		for _, id := range ids {
			gone[id] = true
		}
		switch kind {
		case "task":
			gone = st.under(ids)
			st.Tasks = slices.DeleteFunc(st.Tasks, func(t Task) bool { return gone[t.ID] })
		case "project":
			gone = st.projectsUnder(ids)
			st.Projects = slices.DeleteFunc(st.Projects, func(p Project) bool { return gone[p.ID] })
			st.Sections = slices.DeleteFunc(st.Sections, func(x Section) bool { return gone[x.ProjectID] })
			st.Tasks = slices.DeleteFunc(st.Tasks, func(t Task) bool { return gone[t.ProjectID] })
		case "section":
			st.Sections = slices.DeleteFunc(st.Sections, func(x Section) bool { return gone[x.ID] })
			st.Tasks = slices.DeleteFunc(st.Tasks, func(t Task) bool { return t.SectionID != "" && gone[t.SectionID] })
		case "label":
			names := map[string]bool{}
			st.Labels = slices.DeleteFunc(st.Labels, func(l Label) bool {
				if gone[l.ID] {
					names[l.Name] = true
				}
				return gone[l.ID]
			})
			for i := range st.Tasks {
				st.Tasks[i].Labels = slices.DeleteFunc(st.Tasks[i].Labels, func(n string) bool { return names[n] })
			}
		case "filter":
			st.Filters = slices.DeleteFunc(st.Filters, func(f Filter) bool { return gone[f.ID] })
		default:
			return "", fmt.Errorf("unknown kind %q", kind)
		}
		return "", nil
	})
}

func (st *State) complete(id string, now time.Time, forever bool) {
	t := st.task(id)
	if t == nil || t.Done {
		return
	}
	karma := 3
	if t.Due != nil && !overdue(t, floating(now)) {
		karma = 5
	}
	st.log(now, "completed", t, karma)
	if t.Due != nil && t.Due.Rule != nil && !forever {
		if d := t.Due.Advance(now); d != nil {
			t.Due, t.DueSetAt = d, now.Format(stamp)
			for sub := range st.under([]string{id}) {
				if x := st.task(sub); sub != id {
					x.Done, x.DoneAt = false, ""
				}
			}
			t.Reminders = slices.DeleteFunc(t.Reminders, func(r Reminder) bool { return r.At != "" })
			return
		}
	}
	at := now.Format(stamp)
	for sub := range st.under([]string{id}) {
		if x := st.task(sub); !x.Done {
			x.Done, x.DoneAt = true, at
		}
	}
}

func (s *Store) Complete(ids []string, done bool, forever bool) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		now := s.now()
		if done {
			depth := map[string]int{}
			for _, id := range ids {
				for t := st.task(id); t != nil; t = st.task(t.ParentID) {
					depth[id]++
				}
			}
			ids = slices.Clone(ids)
			slices.SortStableFunc(ids, func(a, b string) int { return depth[b] - depth[a] })
		}
		for _, id := range ids {
			t := st.task(id)
			if t == nil {
				return "", errors.New("that task no longer exists")
			}
			if done {
				st.complete(id, now, forever)
				continue
			}
			if !t.Done {
				continue
			}
			doneAt := t.DoneAt
			for x := t; x != nil; x = st.task(x.ParentID) {
				if !x.Done {
					continue
				}
				x.Done, x.DoneAt = false, ""
			}
			for _, a := range slices.Backward(st.Activity) {
				if a.TaskID == id && a.Type == "completed" {
					if a.At == doneAt {
						st.log(now, "uncompleted", t, -a.Karma)
					}
					break
				}
			}
		}
		if done {
			st.goals(now)
		}
		return "", nil
	})
}

func (s *Store) Reschedule(ids []string, date, hm string) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		d, err := time.Parse(dateFmt, date)
		if err != nil && date != "" {
			return "", fmt.Errorf("%q isn't a valid date", date)
		}
		for _, id := range ids {
			t := st.task(id)
			if t == nil {
				return "", errors.New("that task no longer exists")
			}
			if t.Due == nil {
				t.Due = &Due{}
			}
			if date != "" {
				t.Due.Date = date
			} else if t.Due.Date == "" {
				t.Due.Date = s.now().Format(dateFmt)
			}
			t.DueSetAt = s.now().Format(stamp)
			if hm == "none" {
				t.Due.Time, t.Duration = "", 0
			} else if hm != "" {
				t.Due.Time = hm
			}
			if t.Due.Rule != nil && date != "" {
				t.Due.Rule.Anchor = d.Day()
			}
			if err := st.checkTask(t); err != nil {
				return "", err
			}
		}
		return "", nil
	})
}

type Dest struct {
	ProjectID string `json:"projectId"`
	SectionID string `json:"sectionId"`
	ParentID  string `json:"parentId"`
	BeforeID  string `json:"beforeId"`
	AfterID   string `json:"afterId"`
	Keep      bool   `json:"keep"`
}

func place[T any](list []T, id func(T) string, moving map[string]bool, d Dest) []T {
	var picked, rest []T
	for _, x := range list {
		if moving[id(x)] {
			picked = append(picked, x)
		} else {
			rest = append(rest, x)
		}
	}
	at := len(rest)
	for i, x := range rest {
		if d.BeforeID != "" && id(x) == d.BeforeID {
			at = i
		}
		if d.AfterID != "" && id(x) == d.AfterID {
			at = i + 1
		}
	}
	return slices.Insert(rest, at, picked...)
}

func (s *Store) Move(kind string, ids []string, d Dest) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		moving := map[string]bool{}
		for _, id := range ids {
			moving[id] = true
		}
		switch kind {
		case "task":
			if d.ParentID != "" && st.under(ids)[d.ParentID] {
				return "", errors.New("a task can't move inside its own sub-task")
			}
			inside := map[string]bool{}
			for _, id := range ids {
				for sub := range st.under([]string{id}) {
					if sub != id {
						inside[sub] = true
					}
				}
			}
			for i := range st.Tasks {
				t := &st.Tasks[i]
				if !moving[t.ID] || inside[t.ID] || d.Keep {
					continue
				}
				t.ProjectID, t.SectionID, t.ParentID = d.ProjectID, d.SectionID, d.ParentID
			}
			st.Tasks = place(st.Tasks, taskID, moving, d)
		case "project":
			for id := range moving {
				for p := st.project(d.ParentID); p != nil; p = st.project(p.ParentID) {
					if p.ID == id {
						return "", errors.New("a project can't move inside itself")
					}
				}
			}
			for i := range st.Projects {
				if moving[st.Projects[i].ID] {
					st.Projects[i].ParentID = d.ParentID
				}
			}
			st.Projects = place(st.Projects, projectID, moving, d)
		case "section":
			st.Sections = place(st.Sections, sectionID, moving, d)
		case "label":
			st.Labels = place(st.Labels, labelID, moving, d)
		case "filter":
			st.Filters = place(st.Filters, filterID, moving, d)
		default:
			return "", fmt.Errorf("unknown kind %q", kind)
		}
		return "", nil
	})
}

func (st *State) copyTasks(pick func(Task) bool, now time.Time, edit func(*Task)) map[string]string {
	ids := map[string]string{}
	var copies []Task
	for _, t := range st.Tasks {
		if pick(t) {
			ids[t.ID] = newID()
			copies = append(copies, clone(t))
		}
	}
	for i := range copies {
		c := &copies[i]
		c.ID = ids[c.ID]
		if p, ok := ids[c.ParentID]; ok {
			c.ParentID = p
		}
		c.CreatedAt = now.Format(stamp)
		if edit != nil {
			edit(c)
		}
	}
	st.Tasks = append(st.Tasks, copies...)
	return ids
}

func (s *Store) Duplicate(kind, id string) (Result, error) {
	return s.do(true, func(st *State) (string, error) {
		now := s.now()
		switch kind {
		case "task":
			if st.task(id) == nil {
				return "", errors.New("that task no longer exists")
			}
			tree := st.under([]string{id})
			ids := st.copyTasks(func(t Task) bool { return tree[t.ID] }, now, nil)
			moving := map[string]bool{}
			for _, n := range ids {
				moving[n] = true
			}
			st.Tasks = place(st.Tasks, taskID, moving, Dest{AfterID: id})
			return ids[id], nil
		case "project", "section":
			secs := map[string]string{}
			np := map[string]string{}
			if kind == "project" {
				if _, err := find(st.Projects, projectID, id); err != nil {
					return "", err
				}
				for x := range st.projectsUnder([]string{id}) {
					np[x] = newID()
				}
				var list []Project
				for _, p := range st.Projects {
					list = append(list, p)
					if np[p.ID] != "" {
						if p.ID == id {
							p.Name += " copy"
						} else {
							p.ParentID = np[p.ParentID]
						}
						p.ID = np[p.ID]
						list = append(list, p)
					}
				}
				st.Projects = list
			}
			for _, x := range slices.Clone(st.Sections) {
				if np[x.ProjectID] != "" || (kind == "section" && x.ID == id) {
					old := x.ID
					x.ID = newID()
					secs[old] = x.ID
					if kind == "project" {
						x.ProjectID = np[x.ProjectID]
					} else {
						x.Name += " copy"
					}
					st.Sections = append(st.Sections, x)
				}
			}
			st.copyTasks(func(t Task) bool {
				return np[t.ProjectID] != "" || (kind == "section" && t.SectionID == id)
			}, now, func(t *Task) {
				if n := np[t.ProjectID]; n != "" {
					t.ProjectID = n
				}
				t.SectionID = secs[t.SectionID]
			})
			if np[id] != "" {
				return np[id], nil
			}
			return secs[id], nil
		}
		return "", fmt.Errorf("can't duplicate a %s", kind)
	})
}

func (s *Store) SetView(key string, v ViewOpts) (Result, error) {
	return s.do(false, func(st *State) (string, error) {
		st.Views[key] = v
		return "", nil
	})
}

func (s *Store) parser() Parser { return Parser{Now: s.now(), DMY: s.st.Settings.DMY} }

func (s *Store) ParseDate(text string) (DateResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.parser().ParseDate(text)
}

func (s *Store) ParseQuickAdd(text, projectID string, ignore []string, original string) Parsed {
	s.mu.Lock()
	defer s.mu.Unlock()
	return quickAdd(s.parser(), &s.st, text, projectID, ignore, original)
}

func (s *Store) RunFilter(query string, done bool) ([]FilterList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return runFilter(s.parser(), &s.st, query, done)
}

func (s *Store) Export(path string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := json.MarshalIndent(s.st, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return writeFile(path, b)
}

func (s *Store) Import(path string) (Result, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return Result{}, err
	}
	in := newState()
	var shape struct {
		Tasks    *[]json.RawMessage `json:"tasks"`
		Projects *[]json.RawMessage `json:"projects"`
		Settings *json.RawMessage   `json:"settings"`
	}
	if json.Unmarshal(b, &shape) != nil || shape.Tasks == nil || shape.Projects == nil || shape.Settings == nil || json.Unmarshal(b, &in) != nil {
		return Result{}, errors.New("that file isn't a backup from this app")
	}
	if err := s.Export(filepath.Join(s.BackupDir(), "before-restore-"+time.Now().Format("2006-01-02-150405.000")+".json")); err != nil {
		return Result{}, fmt.Errorf("couldn't save a copy of your current tasks first: %w", err)
	}
	return s.change(true, true, func(st *State) (string, error) {
		seen := map[string]bool{}
		for i := range in.Tasks {
			t := &in.Tasks[i]
			if err := in.checkTask(t); err != nil {
				return "", fmt.Errorf("the backup has a broken task: %w", err)
			}
			if t.ID == "" || seen[t.ID] {
				t.ID = newID()
			}
			seen[t.ID] = true
		}
		in.LastCheck = st.LastCheck
		*st = in
		return "", nil
	})
}

type Alert struct {
	TaskID string
	Title  string
	Body   string
}

func (t *Task) alerts(auto int) []time.Time {
	var out []time.Time
	var due time.Time
	timed := t.Due != nil && t.Due.Time != ""
	if timed {
		due, _ = time.ParseInLocation(dateTimeFmt, t.Due.Date+"T"+t.Due.Time, time.Local)
	}
	set, _ := time.ParseInLocation(stamp, t.DueSetAt, time.Local)
	before := func(n int) time.Time {
		if at := due.Add(-time.Duration(n) * time.Minute); at.After(set) {
			return at
		}
		return due
	}
	rel := false
	for _, r := range t.Reminders {
		if r.At != "" {
			if at, err := time.ParseInLocation(dateTimeFmt, r.At, time.Local); err == nil {
				out = append(out, at)
			}
		} else if timed {
			rel = true
			out = append(out, before(r.Before))
		}
	}
	if timed && !rel && auto >= 0 {
		out = append(out, before(auto))
	}
	return out
}

func (s *Store) Tick() ([]Alert, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	last, err := time.Parse(time.RFC3339, s.st.LastCheck)
	if err != nil || last.After(now) {
		last = now
	}
	if now.Sub(last) > 24*time.Hour {
		last = now.Add(-24 * time.Hour)
	}
	var out []Alert
	for i := range s.st.Tasks {
		t := &s.st.Tasks[i]
		if t.Done || !s.st.Settings.Notify || len(t.Reminders) == 0 && (t.Due == nil || t.Due.Time == "") {
			continue
		}
		if p := s.st.project(t.ProjectID); p != nil && p.Archived {
			continue
		}
		for _, at := range t.alerts(s.st.Settings.AutoReminder) {
			if at.After(last) && !at.After(now) {
				body := "Reminder"
				if t.Due != nil && t.Due.Time != "" {
					layout := "Mon 2 Jan at 3:04 PM"
					if s.st.Settings.Time24 {
						layout = "Mon 2 Jan at 15:04"
					}
					if due, err := time.Parse(dateTimeFmt, t.Due.Date+"T"+t.Due.Time); err == nil {
						body = "Due " + due.Format(layout)
					}
				}
				out = append(out, Alert{t.ID, t.Content, body})
				break
			}
		}
	}
	s.st.LastCheck = now.Format(time.RFC3339)
	changed := s.st.penalty(now)
	if changed {
		s.rev++
		if b, err := os.ReadFile(s.path); err == nil {
			s.dailyBackup(b)
		}
	}
	if changed || len(out) > 0 || s.dirty {
		s.later()
	}
	return out, changed
}

func (s *Store) Background() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.st.Settings.Background
}

func (s *Store) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for s.writing {
		s.idle.Wait()
	}
	s.save()
}

func sortedKeys(m map[string]int) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
