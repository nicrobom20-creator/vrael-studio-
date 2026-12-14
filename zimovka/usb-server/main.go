// Крошечный офлайн-сервер для флешки: раздаёт папку site/ рядом с программой и открывает браузер.
package main

import (
	"fmt"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

func main() {
	exe, _ := os.Executable()
	base := filepath.Dir(exe)
	site := filepath.Join(base, "site")
	if len(os.Args) > 1 {
		site = os.Args[1]
	}
	if _, err := os.Stat(filepath.Join(site, "index.html")); err != nil {
		// запуск из соседней папки (например, bin/)
		alt := filepath.Join(base, "..", "site")
		if _, err2 := os.Stat(filepath.Join(alt, "index.html")); err2 == nil {
			site = alt
		} else {
			fmt.Println("Не найдена папка site с index.html рядом с программой:", site)
			time.Sleep(10 * time.Second)
			os.Exit(1)
		}
	}
	mime.AddExtensionType(".glb", "model/gltf-binary")
	mime.AddExtensionType(".hdr", "application/octet-stream")
	mime.AddExtensionType(".webp", "image/webp")
	mime.AddExtensionType(".wasm", "application/wasm")
	mime.AddExtensionType(".js", "text/javascript")
	mime.AddExtensionType(".woff2", "font/woff2")
	mime.AddExtensionType(".svg", "image/svg+xml")

	var ln net.Listener
	var err error
	for _, p := range []int{8765, 8766, 8767, 8780, 0} {
		ln, err = net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
		if err == nil {
			break
		}
	}
	if err != nil {
		fmt.Println("Не удалось открыть порт:", err)
		time.Sleep(10 * time.Second)
		os.Exit(1)
	}
	url := fmt.Sprintf("http://%s/", ln.Addr().String())
	fmt.Println("Зимовка животных — презентация запущена:", url)
	fmt.Println("Не закрывайте это окно во время показа. Чтобы выключить — закройте окно.")
	fs := http.FileServer(http.Dir(site))
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		fs.ServeHTTP(w, r)
	})
	if os.Getenv("ZIM_NO_BROWSER") == "" {
		go func() { time.Sleep(400 * time.Millisecond); openBrowser(url) }()
	}
	if err := http.Serve(ln, h); err != nil {
		fmt.Println(err)
	}
}
