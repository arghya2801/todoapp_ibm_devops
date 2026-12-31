package core

import (
	"slices"
	"time"
)

type DayCount struct {
	Date  string `json:"date"`
	Count int    `json:"count"`
	Karma int    `json:"karma"`
}

type Stats struct {
	Karma      int        `json:"karma"`
	Level      string     `json:"level"`
	NextLevel  string     `json:"nextLevel"`
	NextAt     int        `json:"nextAt"`
	LevelFrom  int        `json:"levelFrom"`
	Total      int        `json:"total"`
	Today      int        `json:"today"`
	Week       int        `json:"week"`
	Days       []DayCount `json:"days"`
	Weeks      []DayCount `json:"weeks"`
	DayStreak  int        `json:"dayStreak"`
	BestStreak int        `json:"bestStreak"`
	WeekStreak int        `json:"weekStreak"`
	BestWeeks  int        `json:"bestWeeks"`
}

var levels = []struct {
	name string
	at   int
}{{"Beginner", 0}, {"Novice", 500}, {"Intermediate", 2500}, {"Professional", 5000}, {"Expert", 7500}, {"Master", 10000}, {"Grand Master", 20000}, {"Enlightened", 50000}}

func (st *State) weekOf(t time.Time) time.Time {
	t = day(t)
	return t.AddDate(0, 0, -(int(t.Weekday())-st.Settings.WeekStart+7)%7)
}

func (st *State) counts() (map[string]int, map[string]int) {
	days, karma := map[string]int{}, map[string]int{}
	finished := map[string][]string{}
	for _, a := range st.Activity {
		d := a.At[:min(10, len(a.At))]
		karma[d] += a.Karma
		switch a.Type {
		case "completed":
			days[d]++
			finished[a.TaskID] = append(finished[a.TaskID], d)
		case "uncompleted":
			if past := finished[a.TaskID]; len(past) > 0 {
				days[past[len(past)-1]]--
				finished[a.TaskID] = past[:len(past)-1]
			}
		}
	}
	return days, karma
}

func (st *State) away(from, to time.Time) bool {
	a, b := from.Format(dateFmt), to.Format(dateFmt)
	return st.Settings.Vacation && len(st.Breaks) == 0 || slices.ContainsFunc(st.Breaks, func(x Break) bool { return x.From <= b && (x.To == "" || x.To >= a) })
}

func (st *State) stats(now time.Time) Stats {
	days, karma := st.counts()
	today := day(now)
	s := Stats{}
	for _, k := range karma {
		s.Karma += k
	}
	s.Karma = max(s.Karma, 0)
	for i, l := range levels {
		if s.Karma >= l.at {
			s.Level, s.LevelFrom, s.NextLevel, s.NextAt = l.name, l.at, "", 0
			if i+1 < len(levels) {
				s.NextLevel, s.NextAt = levels[i+1].name, levels[i+1].at
			}
		}
	}
	weeks := map[string]int{}
	for d, n := range days {
		s.Total += n
		if t, err := time.Parse(dateFmt, d); err == nil {
			weeks[st.weekOf(t).Format(dateFmt)] += n
		}
	}
	s.Today = days[today.Format(dateFmt)]
	s.Week = weeks[st.weekOf(today).Format(dateFmt)]
	for i := 6; i >= 0; i-- {
		d := today.AddDate(0, 0, -i).Format(dateFmt)
		s.Days = append(s.Days, DayCount{d, days[d], karma[d]})
	}
	for i := 5; i >= 0; i-- {
		d := st.weekOf(today).AddDate(0, 0, -7*i).Format(dateFmt)
		s.Weeks = append(s.Weeks, DayCount{d, weeks[d], 0})
	}
	streak := func(counts map[string]int, goal, step int, end time.Time, off func(time.Time) bool) (int, int) {
		keys := sortedKeys(counts)
		if goal <= 0 || len(keys) == 0 {
			return 0, 0
		}
		start, err := time.Parse(dateFmt, keys[0])
		if err != nil {
			return 0, 0
		}
		cur, best := 0, 0
		for d := start; !d.After(end); d = d.AddDate(0, 0, step) {
			switch {
			case counts[d.Format(dateFmt)] >= goal:
				cur++
				best = max(best, cur)
			case !off(d) && !d.Equal(end):
				cur = 0
			}
		}
		return cur, best
	}
	s.DayStreak, s.BestStreak = streak(days, st.Settings.DailyGoal, 1, today, func(d time.Time) bool {
		return slices.Contains(st.Settings.DaysOff, int(d.Weekday())) || st.away(d, d)
	})
	s.WeekStreak, s.BestWeeks = streak(weeks, st.Settings.WeeklyGoal, 7, st.weekOf(today), func(d time.Time) bool { return st.away(d, d.AddDate(0, 0, 6)) })
	return s
}

func (st *State) goals(now time.Time) {
	s := st.stats(now)
	since := func(kind string, from string) bool {
		for _, a := range st.Activity {
			if a.Type == kind && a.At >= from {
				return true
			}
		}
		return false
	}
	if g := st.Settings.DailyGoal; g > 0 && s.Today >= g && !since("dailyGoal", now.Format(dateFmt)) {
		st.log(now, "dailyGoal", nil, 10)
	}
	if g := st.Settings.WeeklyGoal; g > 0 && s.Week >= g && !since("weeklyGoal", st.weekOf(now).Format(dateFmt)) {
		st.log(now, "weeklyGoal", nil, 25)
	}
}

func (st *State) penalty(now time.Time) bool {
	today := now.Format(dateFmt)
	if st.LastPenalty == today {
		return false
	}
	st.LastPenalty = today
	limit := now.AddDate(0, 0, -5).Format(dateFmt)
	n := 0
	for _, t := range st.Tasks {
		if p := st.project(t.ProjectID); p != nil && p.Archived {
			continue
		}
		if !t.Done && t.Due != nil && t.Due.Date <= limit {
			n++
		}
	}
	if n > 0 && st.Settings.Karma && !st.Settings.Vacation {
		st.log(now, "overdue", nil, -min(n, 10))
	}
	return true
}
