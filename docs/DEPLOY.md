# Putting DeskDusk online

A step-by-step guide. **Nothing here has been done yet.** The steps come from each service's official documentation, read on
1 January 2027 (links at the end). Buttons sometimes get renamed; look for the closest match.

| Piece | Where | Address | Cost |
|---|---|---|---|
| Web app (what people see) | Cloudflare Pages | `https://app.nsgspace.com` | Free plan |
| Server (rules, logins, money) | Oracle Cloud Always Free server | `https://api.nsgspace.com` | Free within the limits |
| Database | Neon PostgreSQL | only the server uses it | Free plan |
| Card top-ups | Stripe, **test mode only** | | Free, no real money |

> **Warning: demo mode is not for real people.**
> These steps start with demo mode on (`SPRING_PROFILES_ACTIVE=demo`). Its password is public and anyone can log in as the
> platform admin with one tap, see everything, and wipe it with "Reset demo data". Never enter a real name, phone number,
> email or student while it is on. Before real use, do [part 12](#12-switching-to-real-use).

Three rules:

- Never put a password or key in Git, a chat or a screenshot. **This GitHub repository is public.**
- Do the parts in order. Each ends with a check: don't go on until it works.
- **PowerShell** means the blue window on your own computer. **Server** means the window after you connect with `ssh` (part 3).

You need: about two hours, a GitHub login, a card for Oracle's sign-up check, and the person who controls `nsgspace.com`.

## 1. Send the code to GitHub without waking Netlify

Netlify builds when `main` changes, or when someone opens a pull request into `main`. The new site needs neither: it uses the
branch `backend`.

1. Stop Netlify first, to be safe: open the site in Netlify, then **Project configuration > Developer settings > Continuous
   deployment > Build settings > Configure**, and set **Build status** to **Stopped builds**. The old site stays online.
2. On the same page, under **Branches and deploy contexts**, check that **Branch deploys** is **None**.
3. In PowerShell, in the project folder:

       git push origin backend

4. GitHub may now offer "Compare & pull request". **Don't press it.** Don't merge into `main` either.

**Check:** the `backend` branch is on GitHub, and Netlify's Deploys page shows nothing new.

## 2. Database: Neon

1. Sign up at [neon.com](https://neon.com) and create a project. Choose **Postgres 17** (18 is chosen by default: change it, the
   backup tools here are version 17) and the region **AWS Asia Pacific (Singapore)**. The region can't be changed later.
2. Press **Connect** and turn **Connection pooling off**. Show the password and copy the address. It looks like:

       postgresql://USER:PASSWORD@ep-something.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require

3. Keep it somewhere private, such as a password manager. In part 5 you cut it up like this:

| Setting | What to put |
|---|---|
| `DATABASE_URL` | `jdbc:postgresql://ep-something.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channelBinding=require` |
| `DATABASE_USERNAME` | the `USER` part |
| `DATABASE_PASSWORD` | the `PASSWORD` part |
| `BACKUP_DATABASE_URL` | the whole address, exactly as Neon shows it |

In `DATABASE_URL`: add `jdbc:` in front, take out `USER:PASSWORD@`, and write `channelBinding`, not `channel_binding` (the wrong
spelling is silently ignored). `sslmode=require` encrypts the connection (SSL); `channelBinding=require` also makes sure it really
is your database at the other end.

**Check:** the address does **not** contain `-pooler`.

Free plan limits: 1 GB of data, about 6 hours of history, and 100 compute hours a month, which is about 400 hours awake. The
database sleeps after 5 quiet minutes and DeskDusk lets it. **Don't add an "uptime monitor" that opens the site every few
minutes**: the hours would run out before the month ends and the app would stop.

## 3. Server: Oracle Cloud

### 3a. Sign up

1. Sign up for the Free Tier at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). It normally asks for a card to check
   who you are.
2. For **home region** choose **Singapore**. Take care: free servers can only be made in the home region, so treat this choice as
   permanent.

### 3b. Create the server

Menu (top left) > **Compute > Instances > Create instance**:

| Field | Choose |
|---|---|
| Name | `deskdusk` |
| Image | **Canonical Ubuntu 24.04** (not "Minimal") |
| Shape | **Ampere**, `VM.Standard.A1.Flex`, **1 OCPU and 4 GB** memory |
| Network | Create new virtual cloud network, create new **public** subnet |
| Public IPv4 address | **Assign** |
| SSH keys | **Generate a key pair for me**, then **Save private key**. You can't download it later |
| Boot volume | leave as it is (about 50 GB) |

Press **Create**. When it is running, write down its **Public IP address**. Below it is called `SERVER-IP`.

- Everything you choose should say "Always Free-eligible". The free limit for Ampere is 2 OCPUs and 12 GB in total. Older guides
  say 4 and 24: that is no longer true.
- **Why not take the maximum?** Oracle may take back a free server that looks idle: for 7 days, processor, network and memory
  all under 20%. DeskDusk hardly uses the first two, so a small server, with more than 20% of its memory in use, is safer.
- **"Out of host capacity"**: no free Ampere servers right now. Try another availability domain if there is one, or later. Or see
  [the smaller server](#if-you-can-only-get-the-small-amd-server).

### 3c. Open the doors in Oracle's network (first firewall)

1. **Networking > Virtual cloud networks**, open the new network, then its public subnet, then **Default Security List**.
2. **Add Ingress Rules**, twice:

| Field | Rule 1 | Rule 2 |
|---|---|---|
| Stateless | not ticked | not ticked |
| Source type | CIDR | CIDR |
| Source CIDR | `0.0.0.0/0` | `0.0.0.0/0` |
| IP protocol | TCP | TCP |
| Source port range | empty | empty |
| Destination port range | `80` | `443` |

Leave the rule for port 22 alone: it is how you connect. Don't open 8080 or 5432.

### 3d. Connect

In PowerShell (change the file name to the key you saved):

    mkdir -Force $HOME\.ssh
    move $HOME\Downloads\ssh-key-YOUR-DATE.key $HOME\.ssh\deskdusk.key
    icacls $HOME\.ssh\deskdusk.key /inheritance:r /grant:r "$($env:USERNAME):R"
    ssh -i $HOME\.ssh\deskdusk.key ubuntu@SERVER-IP

Answer `yes` the first time. You are in when the line starts with `ubuntu@deskdusk`. Keep a private copy of the key: without it
you can't get in.

### 3e. Open the doors on the server itself (second firewall)

Do this **before** installing Docker. **Server:**

    n=$(sudo iptables -L INPUT -n --line-numbers | awk '/REJECT/{print $1; exit}')
    sudo iptables -I INPUT ${n:-1} -m state --state NEW -p tcp --dport 80 -j ACCEPT
    sudo iptables -I INPUT ${n:-1} -m state --state NEW -p tcp --dport 443 -j ACCEPT
    sudo netfilter-persistent save
    sudo iptables -L INPUT -n --line-numbers

**Check:** the lines with `dpt:80` and `dpt:443` are **above** the line with `REJECT`. (That is what the first command is for:
rules below it do nothing.)

- **Never turn on `ufw`** on this server. Oracle warns that it may not start again after a reboot.
- Don't run `netfilter-persistent save` again once Docker is installed: it would also save Docker's own temporary rules.

### 3f. Install Docker

**Server** (from Docker's own guide; paste one block at a time):

    sudo apt update && sudo apt upgrade -y
    sudo apt install -y ca-certificates curl git
    sudo install -m 0755 -d /etc/apt/keyrings
    sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    sudo chmod a+r /etc/apt/keyrings/docker.asc

```
sudo tee /etc/apt/sources.list.d/docker.sources <<END
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "$VERSION_CODENAME")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
END
```

    sudo apt update
    sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker $USER
    exit

The last line logs you out. Connect again with the same `ssh` line. (Being in the `docker` group is as powerful as being the
administrator, so keep your key safe.)

**Check:** `docker run --rm hello-world` says "Hello from Docker!".

## 4. DNS records: the domain owner does this

`nsgspace.com` is looked after at the nameservers `ns1` and `ns2.globaldomaingroup.com`. The owner logs in where the domain was
bought, opens its **DNS records**, and adds two. Add the first **now** and the second in **part 7**.

| When | Type | Name / Host | Value / Points to | TTL |
|---|---|---|---|---|
| Now | `A` | `api` | `SERVER-IP` (only the number) | 300, or automatic |
| Part 7, step 4 | `CNAME` | `app` | `YOUR-PROJECT.pages.dev` | 300, or automatic |

- Some sites want the full name (`api.nsgspace.com`) instead of `api`.
- **Don't change** any other record or the nameservers: the main website and email use them.
- Don't add an `AAAA` record. If the form offers a "proxy" or "CDN" option, turn it off for both.
- On 1 January 2027 neither name was in use, and no `CAA` record was blocking certificates.

**Check**, in PowerShell, after a few minutes: `nslookup api.nsgspace.com 8.8.8.8` shows `SERVER-IP`. Don't start part 5 before it
does: the HTTPS certificate depends on it.

## 5. Start the server

### 5a. Get the code

**Server:**

    git clone --branch backend --single-branch https://github.com/steffifii/deskdusk.git
    cd deskdusk/deploy
    cp .env.example .env
    chmod 600 .env
    mkdir -m 700 backups
    openssl rand -hex 32
    nano .env

`openssl` prints a long random value: copy it, it is your `JWT_SECRET`. `nano` is a simple editor: fill in the settings, then
save with Ctrl+O, Enter, and leave with Ctrl+X.

### 5b. Every setting

In `deploy/.env` on the server. No spaces around `=` and no quotes.

| Setting | What it does | Where to get it |
|---|---|---|
| `DATABASE_URL` | where the database is | part 2 |
| `DATABASE_USERNAME` | database user | part 2 |
| `DATABASE_PASSWORD` | database password | part 2 |
| `JWT_SECRET` | signs logins and password links. Changing it logs everyone out | `openssl rand -hex 32` |
| `WEB_URL` | the only website allowed to use the server (CORS), and the address in password links | `https://app.nsgspace.com`, no `/` at the end |
| `STRIPE_SECRET_KEY` | starts a card top-up. Empty = top-ups off | part 6, starts with `sk_test_` |
| `STRIPE_WEBHOOK_SECRET` | proves a payment message is from Stripe | part 6, starts with `whsec_` |
| `SPRING_PROFILES_ACTIVE` | `demo` = the 9 demo people. Empty = real use | you choose; see the warning at the top |
| `BACKUP_DATABASE_URL` | lets the backup read the database | part 2 |

`PORT` also exists. Leave it out: the server uses 8080, which only Caddy can reach.

For Cloudflare (part 7). These are **not secret**: they end up inside the app.

| Setting | What it does | Value |
|---|---|---|
| `VITE_API_MODE` | `http` = use the real server. Without it the app is the old prototype with pretend data | `http` |
| `VITE_API_URL` | where the server is | `https://api.nsgspace.com`, no `/api`, no `/` at the end |
| `NODE_VERSION` | the version of the build tool | `22` |

### 5c. Build and start

**Server**, in `~/deskdusk/deploy`:

    uname -m
    docker compose up -d --build
    docker compose ps

`uname -m` shows the processor: `aarch64` means ARM, which is what Ampere is. A Docker image only runs on the kind of processor
it was built for. Building **on the server itself**, as here, always makes the right kind. The first build takes several
minutes.

This starts two containers: `api` (DeskDusk) and `caddy`, which gets the HTTPS certificate for `api.nsgspace.com` and renews it
by itself. The first start also creates the tables and, in demo mode, the demo people.

**Check:** open `https://api.nsgspace.com/api/health`. It says `"status":"ok","database":"ok"` with a padlock. If not:

| You see | Look at |
|---|---|
| Nothing loads, or a timeout | the two firewalls (3c, 3e) and the DNS record (4) |
| A certificate warning | `docker compose logs caddy`. Usually the DNS record came too late: `docker compose restart caddy` |
| Error 502 | the server is still starting (wait a minute) or stopped: `docker compose logs api` |
| `"database":"unreachable"` | the three `DATABASE_` settings |

After changing `.env`, run `docker compose up -d` again.

## 6. Card top-ups: Stripe test mode

1. In the [Stripe dashboard](https://dashboard.stripe.com), open the account menu, **Sandboxes**, and choose or create one. Stay
   in it. Never activate live payments for this: the server refuses live keys.
2. Open [API keys](https://dashboard.stripe.com/apikeys) and copy the **secret** key, `sk_test_...`.
3. Open [Webhooks](https://dashboard.stripe.com/webhooks) and press **Create an event destination**:
   - **Your account**
   - payload format **Snapshot** (not Thin: DeskDusk doesn't read those), with the API version offered
   - these four events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `checkout.session.expired`
   - type **Webhook endpoint**, address `https://api.nsgspace.com/api/stripe/webhook`
4. Press **Reveal secret** and copy it, `whsec_...`. It isn't the one `stripe listen` prints on your own computer.
5. On the server, put both in `.env` (`nano .env`), then `docker compose up -d`.

**Check** after part 7: top up S$10 with card `4242 4242 4242 4242`, any future date, any CVC. The balance goes up, and Stripe's
**Event deliveries** shows a `200`.

Stripe tries a failed test message only three times over a few hours. If the server was down longer, ask Stripe for the missed
payments since a day (safe to repeat):

    docker compose run --rm api topups reconcile 2027-01-01

## 7. Web app: Cloudflare Pages

1. Sign up at [cloudflare.com](https://www.cloudflare.com). **Workers & Pages > Create application**. Cloudflare suggests Workers
   first: look at the bottom for **Pages** (**Get started** or **Continue to Pages**).
2. **Import an existing Git repository > GitHub**. Give access to this repository only, choose it, **Begin setup**:

| Field | Value |
|---|---|
| Project name | for example `deskdusk`. It decides the `.pages.dev` address |
| Production branch | `backend` |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory (advanced) | `frontend` |
| Environment variables | the three from 5b: `VITE_API_MODE`, `VITE_API_URL`, `NODE_VERSION` |

   Press **Save and Deploy**. The free plan has 500 builds a month.
3. When it is built: **Custom domains > Set up a custom domain**, type `app.nsgspace.com`, **Continue**. Do this **before** the DNS
   record, or visitors get error 522.
4. The domain owner now adds the `CNAME` from [part 4](#4-dns-records-the-domain-owner-does-this), with the project's real
   `.pages.dev` address. Wait until Cloudflare says **Active**.
5. **Settings > Build > Branch control**: set preview branches to **None**, so only `backend` is built.

**Check:** open `https://app.nsgspace.com`, log in as Ali with one tap, and refresh the page.

The `.pages.dev` address opens but can't log in. That is on purpose: see CORS below. After changing a variable, start a new
deployment (**Deployments**, retry the latest), because the values are built into the app.

### CORS: which website may use the server

Browsers ask the server which website may use it. DeskDusk answers with `WEB_URL` only (and the Android app). If the page opens
but every login says it can't reach the server, compare `WEB_URL` with the address bar, letter by letter. To check, in PowerShell:

    curl.exe -s -o NUL -D - -H "Origin: https://app.nsgspace.com" https://api.nsgspace.com/api/health

There must be a line `Access-Control-Allow-Origin: https://app.nsgspace.com`. With any other website in `Origin` the answer is 403.

## 8. Test a restart

**Server:** `sudo reboot`. Wait two minutes, then open `https://api.nsgspace.com/api/health` again. Docker starts with the server,
and both containers have `restart: unless-stopped`, so they come back by themselves, also after a crash.

The exception: containers you stopped yourself (`docker compose stop`) stay off until `docker compose up -d`.

Then connect again and run `free -m`. "Used" should be clearly more than 20% of "total" (see "idle" in 3b). If it isn't, make the
server smaller: Instances, your server, edit the shape, 3 GB.

## 9. Logs and everyday commands

**Server**, always in `~/deskdusk/deploy`:

| To do | Command |
|---|---|
| See what is running | `docker compose ps` |
| Read the server's log | `docker compose logs --tail 100 api` |
| Follow it live (stop with Ctrl+C) | `docker compose logs -f api` |
| Read the HTTPS log | `docker compose logs --tail 100 caddy` |
| Restart | `docker compose restart api` |
| Stop / start everything | `docker compose stop` / `docker compose up -d` |
| Free disk space | `df -h /` |

Old log lines are deleted by themselves (at most about 50 MB for each container).

## 10. Updates

Pushing `backend` updates the **web app** by itself. The **server** updates only when you do it. When both changed, push with
`git push origin backend` and do this straight away. **Server:**

    cd ~/deskdusk/deploy
    docker compose run --rm --build backup
    git pull
    docker compose up -d --build
    docker image prune -f

The app is away for up to a minute. Check `/api/health`. Changes to the database happen at the start and can't be undone by going
back to older code: that is what the backup on the second line is for.

About once a month, also update the server's own software: `sudo apt update && sudo apt upgrade -y`, then
`docker compose pull caddy`, `docker compose up -d` and `sudo reboot`.

Netlify stays asleep as long as nobody changes `main`, opens a pull request into it, or activates builds again.

## 11. Backups

A backup holds personal data. Keep it private, never in Git.

**By hand:** `docker compose run --rm --build backup`. It says `Saved /backups/deskdusk-....dump`; the file is in
`~/deskdusk/deploy/backups`.

**Every night:** run `crontab -e` (choose nano) and add these two lines at the end. The server's clock is on UTC, so 19:00 is
3 a.m. in Singapore. The second line deletes copies older than 30 days.

    0 19 * * * cd ~/deskdusk/deploy && docker compose run --rm -T backup >> ~/backup.log 2>&1
    30 19 * * * find ~/deskdusk/deploy/backups -name '*.dump' -mtime +30 -delete

**A copy somewhere else, every week.** If Oracle takes the server back, the copies on it are gone too. In PowerShell, to a folder
**outside OneDrive**:

    mkdir -Force C:\deskdusk-backups
    scp -i $HOME\.ssh\deskdusk.key "ubuntu@SERVER-IP:deskdusk/deploy/backups/*.dump" C:\deskdusk-backups\

Look at the dates: nothing warns you if a nightly backup fails. The reason would be in `~/backup.log`.

### Getting back to a backup

1. **Server:** `docker compose stop api`, so nothing changes meanwhile.
2. A mistake in the last hours: use Neon's own restore, to a **new branch** (free plan: about 6 hours back). Otherwise create a new,
   empty Neon database and, on your computer in **Git Bash** in the project folder:

       export RESTORE_DATABASE_URL='the address of the NEW database'
       bash scripts/db-restore.sh /c/deskdusk-backups/deskdusk-....dump

   It refuses a database that already has tables, and checks that every wallet matches its history. After a Neon restore, run that
   check yourself: `DATABASE_URL_TO_CHECK='the address' bash scripts/db-verify.sh`.
3. **Server:** put the new database in `.env` (all four database settings), then `docker compose up -d`.
4. Ask Stripe for payments made after the backup: `docker compose run --rm api topups reconcile 2027-01-01` (the day of the
   backup). Bookings and pantry orders made after the backup are lost.
5. Keep the old database for a while. Practise this every three months.

## 12. Switching to real use

Don't clean up the demo: start with an empty database.

1. Create a **new, empty** Neon database (part 2).
2. In `.env`: the new database in all four settings, a **new** `JWT_SECRET`, and `SPRING_PROFILES_ACTIVE=` with nothing after it.
3. `docker compose up -d`, then make the first admin. It asks for a name, email and password:

       docker compose run --rm api admin create

   If an admin is ever locked out: `docker compose run --rm api admin reset-password`.
4. **Check:** the login page has **no** one-tap buttons, and `demo1234` doesn't work.

Before real customers, also:

- Check what Singapore's PDPA asks of you: the app stores names, phone numbers and guardians' details.
- Consider paid plans. Free ones have no promises: Oracle can take back an idle server, and Neon's free plan keeps about 6 hours of
  history.
- Stripe live mode is blocked in the code on purpose. Turning it on is a separate decision and a separate review.

## If you can only get the small AMD server

`VM.Standard.E2.1.Micro` is also free but has 1 GB of memory: too little to build the app, and tight to run it. Build the image on
your own computer instead, with [Docker Desktop](https://docs.docker.com/desktop/). This also works for an Ampere server.

In PowerShell, in the project folder. Use the platform of the **server**: `linux/amd64` when `uname -m` says `x86_64`, `linux/arm64`
when it says `aarch64`:

    docker buildx build --platform linux/amd64 --load -t deskdusk-api backend
    docker image inspect deskdusk-api --format '{{.Architecture}}'
    docker save -o $HOME\deskdusk-api.tar deskdusk-api
    scp -i $HOME\.ssh\deskdusk.key $HOME\deskdusk-api.tar ubuntu@SERVER-IP:

**Server**, in `~/deskdusk/deploy`, instead of `docker compose up -d --build`:

    docker load -i ~/deskdusk-api.tar
    docker compose up -d --no-build

"exec format error" in the log means the image was built for the wrong processor.

## Android app (APK)

1. Install or update Android Studio and let it install **Android SDK 37** (this computer has 34).
2. Copy `frontend/.env.example` to `frontend/.env.production.local` and set `VITE_API_MODE=http` and
   `VITE_API_URL=https://api.nsgspace.com`. Without this the APK is the prototype with pretend data.
3. Follow "Build the Android app" in the main `README.md`.

Card payments open in the phone's browser. Afterwards, go back to the app: it shows the result. Delete `.env.production.local`
when you want prototype builds again.

## Official pages used

- Oracle: [Always Free limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm),
  [Ubuntu web server tutorial](https://docs.oracle.com/en-us/iaas/developer-tutorials/tutorials/apache-on-ubuntu/01oci-ubuntu-apache-summary.htm),
  [known issues (ufw)](https://docs.oracle.com/en-us/iaas/Content/Compute/known-issues.htm),
  [public IP addresses](https://docs.oracle.com/en-us/iaas/Content/Network/Tasks/managingpublicIPs.htm)
- Docker: [install on Ubuntu](https://docs.docker.com/engine/install/ubuntu/),
  [after installing](https://docs.docker.com/engine/install/linux-postinstall/),
  [building for another processor](https://docs.docker.com/build/building/multi-platform/),
  [firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- Caddy: [running with Docker Compose](https://caddyserver.com/docs/running), [automatic HTTPS](https://caddyserver.com/docs/automatic-https)
- Neon: [Java](https://neon.com/docs/guides/java), [secure connections](https://neon.com/docs/connect/connect-securely),
  [plans](https://neon.com/docs/introduction/plans), [regions](https://neon.com/docs/introduction/regions)
- Cloudflare Pages: [Git setup](https://developers.cloudflare.com/pages/get-started/git-integration/),
  [custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/),
  [limits](https://developers.cloudflare.com/pages/platform/limits/)
- Stripe: [webhooks](https://docs.stripe.com/webhooks), [keys](https://docs.stripe.com/keys), [test cards](https://docs.stripe.com/testing)
- Netlify: [stop builds](https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/),
  [branch deploys](https://docs.netlify.com/deploy/deploy-types/branch-deploys/)
