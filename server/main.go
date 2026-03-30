package main

import (
	"flag"
	"fmt"
	"time"

	"github.com/gofiber/fiber/v3"
	_ "modernc.org/sqlite"
)

var authValue string = ""

func EnsureAuth(c fiber.Ctx) error {
	authHeader := fiber.GetReqHeader[string](c, "X-Server-Key")

	if authHeader != authValue {
		return c.Status(401).SendString("Unauthorized")
	}

	return c.Next()
}

func main() {
	port := flag.Int("port", 8287, "port to run on")
	persist := flag.Bool("persist", false, "enable persistence")
	authkey := flag.String("authkey", "", "authentication key")

	flag.Parse()

	if *authkey == "" {
		panic("auth key is required")
	}

	authValue = *authkey

	app := fiber.New(fiber.Config{
		StreamRequestBody: true,
	})

	app.Use(EnsureAuth)

	app.Get("/", func(c fiber.Ctx) error {
		return c.SendString("Hello, World")
	})

	fmt.Printf("ACTIVE_PORT=%d\n", *port)
	fmt.Printf("PERSISTENCE=%t\n", *persist)

	store := NewStore()
	broker := NewBroker()

	if *persist {
		db, err := NewDB("./pocketcache.db")
		if err != nil {
			panic(err)
		}

		store.db = db
		store.data = db.Load()
	}

	go func() {
		ticker := time.NewTicker(500 * time.Millisecond)
		for range ticker.C {
			store.Sweep()
		}
	}()

	RegisterRoutes(app, store, broker)

	if err := app.Listen(fmt.Sprintf(":%d", *port)); err != nil {
		panic(err)
	}
}
