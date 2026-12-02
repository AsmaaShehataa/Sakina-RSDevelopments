#!/bin/bash
# Run ON THE SERVER as root (not inside psql).
# Creates /root/chatwoot/watchdog.txt, injects into Chatwoot layout, restarts rails.

set -euo pipefail
cd /root/chatwoot

echo "==> Writing watchdog.txt"
cat > /root/chatwoot/watchdog.txt << 'EOF'
<script>
// 1. DYNAMIC VIP CHECKER
function checkVIP() {
    var authData = "";
    try {
        if (window.localStorage) authData += JSON.stringify(localStorage).toLowerCase();
        if (window.sessionStorage) authData += JSON.stringify(sessionStorage).toLowerCase();
        authData += document.cookie.toLowerCase();
    } catch(e) {}

    return (
        authData.indexOf("asmaa.shehata@sakinahegypt.com") !== -1 ||
        authData.indexOf("sakinah.developments@gmail.com") !== -1 ||
        authData.indexOf("mohamed.elrafei@sakinahegypt.com") !== -1
    );
}

// 2. AGGRESSIVE & SAFE KEYBOARD SHORTCUT BLOCKER
window.addEventListener("keydown", function(e) {
    try {
        if (!checkVIP()) {
            var key = (e.key || "").toLowerCase();
            if ((e.ctrlKey || e.metaKey) && (key === "k" || key === "/")) {
                e.preventDefault();
                e.stopPropagation();
            }
            var blockedAltKeys = ["v", "c", "r", "s", "j", "k", "n", "p", "o", "m", "l", "e", "a"];
            if (e.altKey && blockedAltKeys.indexOf(key) !== -1) {
                e.preventDefault();
                e.stopPropagation();
            }
        }
    } catch(err) {}
}, true);

// 3. THE DYNAMIC SECURITY SWEEP
function enforceSecurity() {
  try {
      var isVIP = checkVIP();

      function toggle(el) {
          if (!el) return;
          if (isVIP) {
              el.style.removeProperty("display");
              el.style.removeProperty("pointer-events");
          } else {
              el.style.setProperty("display", "none", "important");
              el.style.setProperty("pointer-events", "none", "important");
          }
      }

      toggle(document.getElementById("toggleConversationFilterButton"));

      document.querySelectorAll("div, a, button, span").forEach(function(el){
        var txt = el.innerText ? el.innerText.trim() : "";
        if((txt.startsWith("All") || txt.startsWith("Unassigned")) && txt.length < 20 && el.tagName !== "SPAN") {
            toggle(el);
        }
        if(txt === "Search..." || (txt.startsWith("Search") && txt.length < 15)) {
            var parent = el.closest("button") || el.closest('div[role="button"]') || el;
            toggle(parent);
        }
      });

      document.querySelectorAll('div[name="Contacts"], div[title="Contacts"]').forEach(function(btn){ toggle(btn); });

      document.querySelectorAll('input[placeholder*="Search"]').forEach(function(input){
          input.disabled = !isVIP;
          toggle(input);
          toggle(input.closest("div"));
      });

      document.querySelectorAll("button, a").forEach(function(btn){
          var html = (btn.innerHTML || "").toLowerCase();
          if(html.indexOf("lucide-edit") !== -1 || html.indexOf("lucide-pen") !== -1 || html.indexOf("compose") !== -1) { toggle(btn); }
      });
  } catch(err) {}
}

// 4. ATTACH TO BROWSER RENDERING ENGINE
enforceSecurity();

var isScheduled = false;
var observer = new MutationObserver(function(mutations) {
    if (!isScheduled) {
        isScheduled = true;
        requestAnimationFrame(function() {
            enforceSecurity();
            isScheduled = false;
        });
    }
});
observer.observe(document.documentElement, { childList: true, subtree: true });
</script>
EOF

echo "==> Backup layout inside container"
docker exec chatwoot-rails-1 sh -lc 'cp /app/app/views/layouts/vueapp.html.erb /app/app/views/layouts/vueapp.html.erb.bak-watchdog'

echo "==> Clean any previous watchdog (keep content before first </html>)"
docker exec chatwoot-rails-1 ruby -e "file='/app/app/views/layouts/vueapp.html.erb'; content=File.read(file); File.write(file, content.split('</html>')[0] + '</html>\n')"

echo "==> Inject watchdog.txt"
cat /root/chatwoot/watchdog.txt | docker exec -i chatwoot-rails-1 sh -c 'cat >> /app/app/views/layouts/vueapp.html.erb'

echo "==> Clear cache + restart"
docker exec chatwoot-rails-1 bundle exec rails runner "Rails.cache.clear" || true
docker restart chatwoot-rails-1

echo "==> Verify VIP emails present"
sleep 3
docker exec chatwoot-rails-1 sh -lc 'grep -n "checkVIP\|asmaa.shehata@sakinahegypt.com\|sakinah.developments@gmail.com\|mohamed.elrafei@sakinahegypt.com" /app/app/views/layouts/vueapp.html.erb'

echo "==> DONE. Test as non-VIP agent and VIP Super Admin."
