# Janai on one VPS

One server runs everything:

```
phones and browsers ──HTTPS──> nginx ─┬─> /var/www/janai           the website (customers + web admin)
                                      └─> Node backend :5002       /api, live updates (/socket.io), SMS gateway
                                              │
                                              └─> MongoDB          Atlas, or on this VPS
```

The **Janai Staff** Android app (admin, staff and delivery staff) talks to the same server.

Throughout this guide, replace `YOUR_DOMAIN` with your domain (for example `janai.in`) and `YOUR_VPS_IP` with the VPS's IP address.

---

## 1. Buy the VPS and point your domain to it

- **Operating system:** Ubuntu 24.04 LTS.
- **Size:** 2 vCPU and 2 GB RAM is enough if the database stays on MongoDB Atlas. Choose 4 GB RAM if MongoDB will also run on the VPS.
- **DNS:** at your domain provider, create two **A records**: `YOUR_DOMAIN` → `YOUR_VPS_IP`, and `www` → `YOUR_VPS_IP`.

## 2. Prepare the server (one time)

Log in as root (`ssh root@YOUR_VPS_IP`) and create a normal user for the app:

```bash
adduser janai                 # choose a strong password
usermod -aG sudo janai
ufw allow OpenSSH && ufw allow 'Nginx Full' && ufw --force enable   # only SSH, 80 and 443 are reachable
```

Log out, log back in as `ssh janai@YOUR_VPS_IP`, then install the tools:

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install nginx git rsync curl certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt -y install nodejs
sudo npm install -g pm2
```

## 3. The database

**Option A: keep MongoDB Atlas (recommended; your data is already there).** In Atlas, open *Network Access* and add `YOUR_VPS_IP`. Use the same `MONGODB_URI` you use today.

**Option B: MongoDB on the VPS.** The backend uses MongoDB transactions, so MongoDB must run as a replica set. A one-server replica set is enough.

```bash
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | sudo gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor
echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list
sudo apt update && sudo apt -y install mongodb-org
printf 'replication:\n  replSetName: rs0\n' | sudo tee -a /etc/mongod.conf
sudo systemctl enable --now mongod
mongosh --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] })'
```

Then use `MONGODB_URI=mongodb://127.0.0.1:27017/janai?replicaSet=rs0`. MongoDB only listens on the server itself (`bindIp: 127.0.0.1`), and the firewall from step 2 blocks port 27017.

To move your existing data from Atlas, run `mongodump --uri "<Atlas URI>" --out ~/atlas-dump`, then `mongorestore --uri "mongodb://127.0.0.1:27017/?replicaSet=rs0" ~/atlas-dump`. Set up the daily backup in step 9.

## 4. Get the code

On your PC, commit and push your work to GitHub. Then, on the VPS:

```bash
cd ~ && git clone https://github.com/Gk1503/Janai.git
```

For a private repository, GitHub asks for a username and a *personal access token* (GitHub → Settings → Developer settings), or you can set up an SSH deploy key.

## 5. Backend settings

```bash
nano ~/Janai/backend/.env
chmod 600 ~/Janai/backend/.env
```

```ini
NODE_ENV=production
PORT=5002
# nginx forwards every request: this makes login throttling see the customer's address, not nginx's.
TRUST_PROXY=loopback
MONGODB_URI=...                      # from step 3
JWT_SECRET=...                       # paste the output of: openssl rand -hex 48
ADMIN_ID=admin
ADMIN_PASSWORD=...                   # 12+ characters; only used to create the owner account on first start
# The SMS gateway now runs inside this backend:
SMS_GATEWAY_URL=http://127.0.0.1:5002
SMS_GATEWAY_KEY=sg_...               # the gateway's API key, as today
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=...
SMTP_PASS=...
# Push notifications for the staff app (step 8). Leave this commented out until then.
# FCM_SERVICE_ACCOUNT_FILE=/home/janai/secrets/firebase-service-account.json
```

In production the backend **refuses to start** if `JWT_SECRET` or `ADMIN_PASSWORD` is weak, or if the owner account still has a default password such as `admin123`. If that happens, change the owner's password in the admin panel and start again.

## 6. Go live

```bash
bash ~/Janai/deploy/update.sh        # installs packages, builds the website, starts the API
pm2 startup                          # prints one sudo command: run it, so the API starts after a reboot
pm2 save
```

Set up nginx and HTTPS:

```bash
sudo cp ~/Janai/deploy/nginx/janai.conf /etc/nginx/sites-available/janai
sudo sed -i 's/YOUR_DOMAIN/janai.in/g' /etc/nginx/sites-available/janai      # your domain here
sudo ln -s /etc/nginx/sites-available/janai /etc/nginx/sites-enabled/janai
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN --redirect           # free certificate, auto-renews
```

To check that it works:

- `https://YOUR_DOMAIN` shows the shop.
- `https://YOUR_DOMAIN/api/health` shows `{"status":"ok"}`.
- `https://YOUR_DOMAIN/admin` shows the web admin. The small dot on its bell turns green when live updates are connected.

The SMS gateway phone app's server address is now `https://YOUR_DOMAIN`.

## 7. The staff app (APK)

On your PC:

1. In `frontend/.env.app`, set `VITE_SERVER_URL=https://YOUR_DOMAIN`. The app then connects to your server without asking for an address.
2. For every new APK you hand out, raise `versionCode` (1, 2, 3 …) and `versionName` in `frontend/android/app/build.gradle`.
3. Build the APK:
   ```bash
   cd frontend
   npm run android:apk
   ```
   The APK is saved as `frontend/release/janai-staff-<version>.apk`.
4. Send the APK to staff (WhatsApp, Google Drive or a USB cable). On the phone, open it and allow *Install unknown apps* when Android asks. Installing a newer APK over the old one keeps everyone signed in.

**Signing key.** Every APK is signed with `C:\Users\Gopal\Janai-App-Signing\janai-staff-release.jks`. Its password is in `README.txt` in the same folder and in `frontend/android/keystore.properties`. Back up that folder. If it is lost, no phone can update the app: everyone has to uninstall it and install it again.

**When to rebuild the APK.** The app contains the admin and delivery screens. Changes to those screens need a new APK, made as in steps 2–4. Backend changes and website changes only need `update.sh`.

**Optional hardening.** Once everything runs on HTTPS, you can remove `"cleartext": true` and `"allowMixedContent": true` from `frontend/capacitor.config.json` before building. After that, the app cannot connect to a test PC on the shop Wi-Fi.

## 8. Push notifications (optional, about 15 minutes)

Without this step, the app still gets live updates, with a notification sound, while it is open or running in the background. With Firebase push, phones are alerted even when the app is fully closed.

1. Go to <https://console.firebase.google.com> and create a project. Add an **Android app** with the package name `com.janai.staff`.
2. Download `google-services.json` and save it as `frontend/android/app/google-services.json`. Then rebuild the APK (step 7). Push is switched on automatically when this file exists.
3. In Firebase, open *Project settings → Service accounts → Generate new private key*. Copy the downloaded file to the VPS:
   ```bash
   mkdir -p ~/secrets && chmod 700 ~/secrets
   # from your PC:  scp firebase-key.json janai@YOUR_VPS_IP:~/secrets/firebase-service-account.json
   chmod 600 ~/secrets/firebase-service-account.json
   ```
4. In `backend/.env`, uncomment `FCM_SERVICE_ACCOUNT_FILE`, then run `pm2 restart janai-api --update-env`.

## 9. Everyday use

| Task | Command (on the VPS) |
| --- | --- |
| Put new code live (after `git push` on your PC) | `bash ~/Janai/deploy/update.sh` |
| See the backend log | `pm2 logs janai-api` |
| Restart the backend | `pm2 restart janai-api --update-env` |
| Backend status, memory, restarts | `pm2 status` |

**Backups (Option B database only).** Atlas backs itself up; a database on the VPS does not. To keep 14 days of daily dumps, run `crontab -e` and add:

```
30 2 * * * mongodump --uri "mongodb://127.0.0.1:27017/janai?replicaSet=rs0" --archive=$HOME/backups/janai-$(date +\%F).gz --gzip && find $HOME/backups -name 'janai-*.gz' -mtime +14 -delete
```

Run `mkdir -p ~/backups` once first. From time to time, copy the backups off the server as well.

## Troubleshooting

- **502 Bad Gateway:** the backend is not running. Check `pm2 logs janai-api --lines 50`.
- **The dot on the bell stays grey:** the `/socket.io/` part of the nginx file is missing. Run `sudo nginx -t`, then reload nginx.
- **Everyone is told "too many attempts" at once:** `TRUST_PROXY=loopback` is missing from `backend/.env`.
- **The app says it cannot reach the server:** open `https://YOUR_DOMAIN/api/health` in the phone's browser. If that page loads, tap *Change* under the server name on the app's sign-in screen and check the address.
