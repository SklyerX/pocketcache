package main

import (
	"errors"
	"sync"
	"time"
)

type Entry struct {
	Value     any
	ExpiresAt *time.Time
}

type Store struct {
	mu   sync.RWMutex
	data map[string]Entry
	db   *DB
}

func NewStore() *Store {
	return &Store{
		data: make(map[string]Entry),
	}
}

func (s *Store) Set(key string, value any, expiry int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry := Entry{
		Value:     value,
		ExpiresAt: nil,
	}

	if expiry > 0 {
		t := time.Now().Add(time.Duration(expiry) * time.Second)
		entry.ExpiresAt = &t
	}

	s.data[key] = entry

	if s.db != nil {
		s.db.Save(key, entry)
	}
}

func (s *Store) Get(key string) (any, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	val, ok := s.data[key]

	if !ok {
		return nil, false
	}

	if val.ExpiresAt != nil && time.Now().After(*val.ExpiresAt) {
		return nil, false
	}

	return val.Value, true
}

func (s *Store) Del(key string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, exists := s.data[key]; exists {
		delete(s.data, key)

		if s.db != nil {
			s.db.Delete(key)
		}

		return true
	}

	return false
}

func (s *Store) Expire(key string, expiry int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	if entry, exists := s.data[key]; exists {
		t := time.Now().Add(time.Duration(expiry) * time.Second)

		entry.ExpiresAt = &t
		s.data[key] = entry

		if s.db != nil {
			s.db.Save(key, entry)
		}

		return true
	}

	return false
}

func (s *Store) Ttl(key string) int {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entry, exists := s.data[key]

	if !exists {
		return -2
	}

	if entry.ExpiresAt == nil {
		return -1
	}

	if time.Now().After(*entry.ExpiresAt) {
		return -2
	}

	diff := entry.ExpiresAt.Sub(time.Now())

	secondsLeft := diff.Seconds()

	return int(secondsLeft)
}

func (s *Store) Sweep() {
	s.mu.Lock()
	defer s.mu.Unlock()

	for key, entry := range s.data {
		if entry.ExpiresAt == nil {
			continue
		}

		if !time.Now().After(*entry.ExpiresAt) {
			continue
		}

		delete(s.data, key)

		if s.db != nil {
			s.db.Delete(key)
		}
	}
}

func (s *Store) incrBy(key string, delta int) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, ok := s.data[key]

	if !ok {
		entry := Entry{
			Value: delta,
		}

		s.data[key] = entry

		if s.db != nil {
			s.db.Save(key, entry)
		}

		return delta, nil
	}

	val, ok := entry.Value.(int)

	if !ok {
		return 0, errors.New("Value not a number")
	}

	entry.Value = val + delta
	s.data[key] = entry

	if s.db != nil {
		s.db.Save(key, entry)
	}

	return val + delta, nil
}

func (s *Store) Incr(key string) (int, error) {
	val, err := s.incrBy(key, 1)
	return val, err
}

func (s *Store) Decr(key string) (int, error) {
	val, err := s.incrBy(key, -1)
	return val, err
}

func (s *Store) HSet(key, field string, value any) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	entry, exists := s.data[key]

	if !exists {
		entry = Entry{
			Value: make(map[string]any),
		}
	}

	m := entry.Value.(map[string]any)
	_, fieldExists := m[field]
	m[field] = value
	entry.Value = m
	s.data[key] = entry

	if s.db != nil {
		s.db.Save(key, entry)
	}

	return fieldExists
}

func (s *Store) HGet(key, field string) any {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entry, exists := s.data[key]

	if !exists {
		return nil
	}

	hashMap := entry.Value.(map[string]any)
	val, fieldExists := hashMap[field]

	if !fieldExists {
		return nil
	}

	return val
}

func (s *Store) HGetAll(key string) map[string]any {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entry, exists := s.data[key]

	if !exists {
		return nil
	}

	hashMap := entry.Value.(map[string]any)

	cp := make(map[string]any, len(hashMap))
	for k, v := range hashMap {
		cp[k] = v
	}

	return cp
}
