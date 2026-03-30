package main

import (
	"bufio"
	"encoding/json"
	"fmt"

	"github.com/gofiber/fiber/v3"
)

type SetRequestData struct {
	Key    string `json:"key"`
	Value  any    `json:"value"`
	Expiry int    `json:"expiry"`
}

type ExpireRequestData struct {
	Expiry int `json:"expiry"`
}

type HSetRequestData struct {
	Field string `json:"field"`
	Value any    `json:"value"`
}

type PublishRequest struct {
	Data struct {
		Payload any `json:"payload"`
	} `json:"data"`
}

func RegisterRoutes(app *fiber.App, store *Store, broker *Broker) {
	app.Post("/set", func(c fiber.Ctx) error {
		d := new(SetRequestData)

		if err := c.Bind().Body(&d); err != nil {
			return c.Status(400).SendString(err.Error())
		}

		store.Set(d.Key, d.Value, d.Expiry)

		return c.SendStatus(201)
	})

	app.Get("/get/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		val, ok := store.Get(key)

		if !ok || val == nil {
			return c.Status(404).JSON(fiber.Map{
				"error": "Key not found",
			})
		}

		return c.JSON(fiber.Map{
			"data": val,
		})
	})

	app.Delete("/del/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		existed := store.Del(key)

		return c.JSON(fiber.Map{
			"existed": existed,
		})
	})

	app.Post("/expire/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		d := new(ExpireRequestData)

		if err := c.Bind().Body(&d); err != nil {
			return c.Status(400).SendString(err.Error())
		}

		existed := store.Expire(key, d.Expiry)

		return c.JSON(fiber.Map{
			"data": fiber.Map{"existed": existed},
		})
	})

	app.Get("/ttl/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		ttl := store.Ttl(key)

		return c.JSON(fiber.Map{
			"data": fiber.Map{"ttl": ttl},
		})
	})

	app.Post("/incr/:key", func(c fiber.Ctx) error {
		key := c.Params("key")
		val, err := store.Incr(key)

		if err != nil {
			return c.SendStatus(500)
		}

		return c.JSON(fiber.Map{
			"data": fiber.Map{"value": val},
		})
	})

	app.Post("/decr/:key", func(c fiber.Ctx) error {
		key := c.Params("key")
		val, err := store.Decr(key)

		if err != nil {
			return c.SendStatus(500)
		}

		return c.JSON(fiber.Map{
			"data": fiber.Map{"value": val},
		})
	})

	app.Post("/hset/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		d := new(HSetRequestData)

		if err := c.Bind().Body(&d); err != nil {
			return c.Status(400).SendString(err.Error())
		}

		exists := store.HSet(key, d.Field, d.Value)

		return c.JSON(fiber.Map{
			"data": fiber.Map{"exists": exists},
		})
	})

	app.Get("/hget/:key/:field", func(c fiber.Ctx) error {
		key := c.Params("key")
		field := c.Params("field")

		val := store.HGet(key, field)

		return c.JSON(fiber.Map{
			"data": val,
		})
	})

	app.Get("/hgetall/:key", func(c fiber.Ctx) error {
		key := c.Params("key")

		val := store.HGetAll(key)

		return c.JSON(fiber.Map{
			"data": val,
		})
	})

	app.Post("/publish/:channel", func(c fiber.Ctx) error {
		channel := c.Params("channel")
		var payload map[string]any

		if err := c.Bind().Body(&payload); err != nil {
			return c.Status(400).SendString(err.Error())
		}

		d, err := json.Marshal(payload)

		if err != nil {
			return c.Status(400).SendString("Malformed JSON")
		}

		sp := string(d)

		broker.Publish(channel, sp)

		return c.JSON(fiber.Map{
			"data": "sent",
		})
	})

	app.Get("/subscribe/:channel", func(c fiber.Ctx) error {
		channel := c.Params("channel")

		msgChan := make(chan string, 64)
		broker.Subscribe(channel, msgChan)

		c.Set("Content-Type", "text/event-stream")
		c.Set("Cache-Control", "no-cache")
		c.Set("Connection", "keep-alive")
		c.Set("Transfer-Encoding", "chunked")
		c.Set("X-Accel-Buffering", "no")

		return c.SendStreamWriter(func(w *bufio.Writer) {
			defer func() {
				broker.Unsubscribe(channel, msgChan)
			}()
			for msg := range msgChan {
				fmt.Fprintf(w, "data: %s\n\n", msg)
				if err := w.Flush(); err != nil {
					return
				}
			}
		})
	})
}
