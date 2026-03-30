package sub

import (
	"bufio"
	"flag"
	"fmt"
	"net/http"
	"os"
	"strings"
)

func subscribe(host string, port int, authKey string, channel string) {
	url := fmt.Sprintf("http://%s:%d/subscribe/%s", host, port, channel)

	req, _ := http.NewRequest("GET", url, nil)
	req.Header.Set("X-Server-Key", authKey)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to connect to channel %s: %s\n", channel, err)
		return
	}
	defer resp.Body.Close()

	reader := bufio.NewReader(resp.Body)
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			break
		}
		line = strings.TrimPrefix(line, "data: ")
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		fmt.Printf("{\"channel\": \"%s\", \"data\": %s}\n", channel, line)
	}
}

func main() {
	port := flag.Int("port", 8287, "port to run on")
	host := flag.String("port", "localhost", "where is the pocketcache instance located at?")
	authkey := flag.String("authkey", "", "authentication key")
	channels := flag.String("channels", "", "comma separated channels")

	flag.Parse()

	list := strings.Split(*channels, ",")

	if *authkey == "" {
		panic("auth key is required")
	}

	if len(list) == 0 {
		panic("Channels cannot be 0")
	}

	for _, ch := range list {
		go subscribe(*host, *port, *authkey, ch)
	}

	select {}
}
