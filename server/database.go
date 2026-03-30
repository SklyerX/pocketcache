package main

import (
	"database/sql"
	"encoding/json"
	"time"
)

type DB struct {
	conn *sql.DB
}

func NewDB(path string) (*DB, error) {
	db, err := sql.Open("sqlite", path)

	if err != nil {
		return nil, err
	}

	_, err = db.Exec(`
CREATE TABLE IF NOT EXISTS store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at INTEGER
)`)

	if err != nil {
		return nil, err
	}

	return &DB{
		conn: db,
	}, nil
}

func (d *DB) Save(key string, entry Entry) bool {
	val, err := json.Marshal(entry.Value)

	if err != nil {
		return false
	}

	var expiresAt *int64
	if entry.ExpiresAt != nil {
		ms := entry.ExpiresAt.UnixMilli()
		expiresAt = &ms
	}

	_, err = d.conn.Exec(`
	INSERT INTO store (key, value, expires_at)
		VALUES (?, ?, ?)
	ON CONFLICT(key) DO UPDATE SET
		value = excluded.value,
		expires_at = excluded.expires_at
	`, key, val, expiresAt)

	if err != nil {
		return false
	}

	return true
}

func (d *DB) Load() map[string]Entry {
	result := make(map[string]Entry)

	rows, err := d.conn.Query("SELECT key, value, expires_at FROM store")
	if err != nil {
		return result
	}
	defer rows.Close()

	for rows.Next() {
		var key string
		var value []byte
		var expiresAt *int64

		if err := rows.Scan(&key, &value, &expiresAt); err != nil {
			continue
		}

		var val any
		json.Unmarshal(value, &val)

		entry := Entry{Value: val}

		if expiresAt != nil {
			t := time.UnixMilli(*expiresAt)
			entry.ExpiresAt = &t
		}

		result[key] = entry
	}

	return result
}

func (d *DB) Delete(key string) bool {
	_, err := d.conn.Exec(`DELETE FROM store WHERE key = ?`, key)

	if err != nil {
		return false
	}

	return true
}
