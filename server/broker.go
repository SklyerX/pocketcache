package main

import (
	"fmt"
	"sync"
)

type Broker struct {
	mu       sync.RWMutex
	channels map[string][]chan string
}

func NewBroker() *Broker {
	return &Broker{
		channels: make(map[string][]chan string),
	}
}

func (b *Broker) Subscribe(channel string, ch chan string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.channels[channel] = append(b.channels[channel], ch)
}

func (b *Broker) Unsubscribe(channel string, ch chan string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	subs := b.channels[channel]
	for i, sub := range subs {
		if sub == ch {
			b.channels[channel] = append(subs[:i], subs[i+1:]...)
			break
		}
	}
}

func (b *Broker) Publish(channel, payload string) {
	b.mu.RLock()
	defer b.mu.RUnlock()
	fmt.Println("publishing to", channel, "subs:", len(b.channels[channel]))
	for _, ch := range b.channels[channel] {
		select {
		case ch <- payload:
		default:
		}
	}
}
