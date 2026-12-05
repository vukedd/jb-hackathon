package httpapi

import (
	"io/fs"
	"net/http"
	"path"
	"strings"
)

// spaHandler serves the built Angular app from fsys (plan §2.3, STATIC_DIR):
//
//   - an existing file is served as-is (/main-AB12.js, /assets/kodee.svg)
//   - a path without a file extension gets index.html, so client-side routes
//     such as /leaderboard or /setup work on reload
//   - a missing path with an extension is a real 404, never index.html,
//     so a missing script is not answered with HTML
//
// index.html and the service-worker files are sent with no-cache so tablets
// pick up a new version; Angular gives every other file a hashed name.
func spaHandler(fsys fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/") // Clean removes any ".."
		if name == "" {
			name = "index.html"
		}

		if info, err := fs.Stat(fsys, name); err != nil || info.IsDir() {
			if path.Ext(name) != "" && err != nil {
				http.NotFound(w, r)
				return
			}
			name = "index.html"
		}

		switch name {
		case "index.html", "ngsw.json", "ngsw-worker.js":
			w.Header().Set("Cache-Control", "no-cache")
		}
		serveFile(w, r, fsys, name)
	})
}

// serveFile serves one file without http.FileServer's redirects
// (it would redirect /index.html to /, and list directories).
func serveFile(w http.ResponseWriter, r *http.Request, fsys fs.FS, name string) {
	f, err := fsys.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	rs, ok := f.(interface {
		Read([]byte) (int, error)
		Seek(int64, int) (int64, error)
	})
	if !ok {
		http.Error(w, "cannot serve file", http.StatusInternalServerError)
		return
	}
	http.ServeContent(w, r, name, info.ModTime(), rs)
}
