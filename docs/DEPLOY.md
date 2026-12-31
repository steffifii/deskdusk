# Putting DeskDusk online

A step-by-step guide. **Nothing here has been done yet.** The steps come from each service's official documentation, read on
1 January 2027 (links at the end). Buttons sometimes get renamed; look for the closest match.

| Piece | Where | Address | Cost |
|---|---|---|---|
| Web app (what people see) | Cloudflare Pages | `https://app.nsgspace.com` | Free plan |
| Server (rules, logins, money) | Oracle Cloud Always Free server | `https://api.nsgspace.com` | Free within the limits |
| Database | Neon PostgreSQL | only the server uses it | Free plan |
| Card top-ups | Stripe, **test mode only** | | Free, no real money |

The order: make the server (1), build DeskDusk on your laptop and copy it over (2), **test it there with a throw-away database**
(3), switch to Neon (4), and only then the domain, HTTPS, Stripe and the web app (5 to 8).

> **Warning: demo mode is not for real people.**
> These steps start with demo mode on (`SPRING_PROFILES_ACTIVE=demo`). Its password is public and anyone can log in as the
> platform admin with one tap, see everything, and wipe it with "Reset demo data". Never enter a real name, phone number,
> email or student while it is on. Before real use, do [part 13](#13-switching-to-real-use).

Three rules:

- Never put a password or key in Git, a chat or a screenshot. **This GitHub repository is public.** Passwords live only in the
  file `.env` on the server.
- Do the parts in order. Each ends with a check: don't go on until it works.
- **PowerShell** means the blue window on your laptop. **Server** means the window after you connect with `ssh` (part 1d).

You need a card for Oracle's sign-up check, Java 21 on the laptop (already there), and, from part 5, the person who controls
`nsgspace.com`. You don't need Docker on the laptop: it only runs on the server.

## 1. Server: Oracle Cloud

### 1a. Sign up

1. Sign up for the Free Tier at [oracle.com/cloud/free](https://www.oracle.com/cloud/free/). It normally asks for a card to check
   who you are.
2. For **home region** choose **Singapore**. Take care: free servers can only be made in the home region, so treat this choice as
   permanent.

### 1b. Create the server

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

### 1c. Open the doors in Oracle's network (first firewall)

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

### 1d. Connect

**PowerShell.** First put the key in its place (change the file name to the one you saved):

    mkdir -Force $HOME\.ssh
    move $HOME\Downloads\ssh-key-YOUR-DATE.key $HOME\.ssh\deskdusk.key
    icacls $HOME\.ssh\deskdusk.key /inheritance:r /grant:r "$($env:USERNAME):R"

Now three lines you need **every time you open a new PowerShell window**. Put your server's number in the third:

    cd $HOME\OneDrive\Documents\GitHub\deskdusk
    $key = "$HOME\.ssh\deskdusk.key"
    $server = "ubuntu@SERVER-IP"

Connect:

    ssh -i $key $server

Answer `yes` the first time. You are in when the line starts with `ubuntu@deskdusk`; type `exit` to leave. Keep a private copy of
the key: without it you can't get in.

### 1e. Open the doors on the server itself (second firewall)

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

### 1f. Install Docker

**Server** (from Docker's own guide; paste one block at a time):

    sudo apt update && sudo apt upgrade -y
    sudo apt install -y ca-certificates curl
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

## 2. Build on the laptop, copy to the server

The laptop makes one file, `app.jar`: the whole DeskDusk server. It works on every kind of processor. The server then wraps it in a
Docker image. GitHub isn't involved.

Close Chrome and other big programs first: the build needs some memory.

**Step 1. PowerShell:** build it. This takes a few minutes and says nothing when it works.

    $env:MAVEN_OPTS = "-Xmx512m"
    cd backend
    .\mvnw.cmd -B -q clean package "-Dmaven.test.skip=true"
    cd ..

**Step 2. PowerShell:** put it with the server files.

    Copy-Item backend\target\deskdusk-backend-0.1.0.jar deploy\api\app.jar
    (Get-Item deploy\api\app.jar).Length / 1MB

**Check:** a number around 50. (Git ignores this file.)

**Step 3. PowerShell:** make sure there is no `.env` on the laptop's side, because it would replace the server's.

    Test-Path deploy\.env

**Check:** it says `False`.

**Step 4. PowerShell:** copy the `deploy` folder, with the jar in it, to the server.

    scp -i $key -r deploy "${server}:"

**Step 5. Server:** look at what arrived, and at the processor.

    ls ~/deploy ~/deploy/api
    uname -m

**Check:** you see `compose.yaml`, `compose.test.yaml` and `app.jar`. `aarch64` means ARM (64-bit), which is what Ampere is.

## 3. Test on the server first

This starts DeskDusk with the demo people and a **temporary PostgreSQL** next to it. Nothing is open to the internet: the port only
listens on the server itself, and you reach it through a private tunnel. No domain, Neon or Stripe is needed.

### 3a. Start it

**Step 1. Server:** make the settings file, with a random secret in it.

    cd ~/deploy
    cp .env.example .env
    chmod 600 .env
    sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" .env
    mkdir -m 700 backups

**Step 2. Server:** build the image and start. The first time takes a few minutes.

    docker compose -f compose.test.yaml up -d --build

**Step 3. Server:** check that the image fits the processor.

    docker image inspect deskdusk-api --format '{{.Architecture}}'
    docker compose -f compose.test.yaml ps

**Check:** `arm64`, and both `api` and `testdb` are "Up", not "Restarting".

### 3b. Were the tables made? (Flyway migrations)

**Server**, after about half a minute:

    docker compose -f compose.test.yaml logs api | grep -iE "migrat|Started Desk"
    docker compose -f compose.test.yaml exec testdb psql -U deskdusk -c "SELECT version, description, success FROM flyway_schema_history ORDER BY installed_rank"

**Check:** the log says `Successfully applied 2 migrations` and `Started DeskDuskApplication`. The table has two rows, `schema` and
`append only ledger`, both with `t` (true).

### 3c. Is the port really closed?

**Step 1. Server:**

    sudo ss -tlnp | grep 8080

**Check:** it says `127.0.0.1:8080`, not `0.0.0.0:8080` or `*:8080`.

**Step 2. PowerShell** (type the server's number):

    Test-NetConnection SERVER-IP -Port 8080 | Select-Object TcpTestSucceeded

**Check:** `False`. This takes about 20 seconds. If it says `True`, stop: `docker compose -f compose.test.yaml down` on the server,
and look for a rule for 8080 in part 1c.

### 3d. Open the tunnel

Open a **second PowerShell window**, type the three lines from part 1d, then:

    ssh -i $key -N -L 8080:127.0.0.1:8080 $server

It shows nothing and seems to hang: that is right. **Leave this window open.** While it runs, port 8080 on your laptop is the
server's port 8080. Ctrl+C closes it.

"Address already in use" means something on your laptop uses 8080, for example a DeskDusk server you started earlier. Stop that
first.

### 3e. Health and login

In the **first PowerShell window**. Step 1, health:

    $api = "http://127.0.0.1:8080/api"
    Invoke-RestMethod "$api/health"

**Check:** `ok` and `ok`. Step 2, log in as Ali:

    $body = @{ email = 'ali@acme.test'; password = 'demo1234' } | ConvertTo-Json
    $login = Invoke-RestMethod "$api/auth/login" -Method Post -ContentType 'application/json' -Body $body
    $me = @{ Authorization = "Bearer $($login.token)" }
    $login.me.user.fullName

**Check:** `Ali Rahman`. Step 3, without a login it must refuse:

    Invoke-RestMethod "$api/me"

**Check:** a red error with `401`. That is what you want here.

### 3f. Does the data survive a restart?

**Step 1. PowerShell:** let Ali buy a kopi, and remember the balance.

    $items = Invoke-RestMethod "$api/pantry/items" -Headers $me
    $kopi = $items | Where-Object { $_.name -eq 'Kopi' }
    $order = @{ lines = @(@{ itemId = $kopi.id; qty = 1 }); clientRequestId = [guid]::NewGuid() } | ConvertTo-Json -Depth 4
    (Invoke-RestMethod "$api/wallets/me" -Headers $me).balanceCents
    (Invoke-RestMethod "$api/pantry/orders" -Method Post -ContentType 'application/json' -Headers $me -Body $order).balanceCents

**Check:** two numbers in cents, the second one lower. Write the second down.

**Step 2. Server:** throw both containers away and make them again. The data is kept in a separate "volume".

    docker compose -f compose.test.yaml down
    docker compose -f compose.test.yaml up -d

(Never add `-v` here: that deletes the data.)

**Step 3. PowerShell**, after half a minute:

    (Invoke-RestMethod "$api/wallets/me" -Headers $me).balanceCents

**Check:** the same number as you wrote down.

**Step 4. Server:** now a real reboot.

    sudo reboot

Wait two minutes. The tunnel has closed: start it again in the second window (3d), then repeat step 3. **Check:** still the same
number, without you starting anything.

### 3g. Memory

**Server** (connect again first):

    docker stats --no-stream
    free -m

**Check:** in `MEM USAGE / LIMIT`, `api` stays well under its limit of 1 GiB, and in `free -m` the "available" number is above 500.
"Used" should also be more than 20% of "total", or Oracle may think the server is idle (see 1b). If it is less, make the server
smaller later: Instances, your server, edit the shape, 3 GB.

### 3h. Optional: click through the app

The web app on your laptop can use the server through the tunnel. **PowerShell**, in the first window:

    cd frontend
    $env:VITE_API_MODE = "http"
    npm run dev

Open `http://localhost:5173` and use the one-tap logins. Stop with Ctrl+C, then:

    Remove-Item Env:VITE_API_MODE
    cd ..

Card top-ups say they aren't set up: that comes in part 7.

## 4. Remove the temporary database, switch to Neon

### 4a. Remove it

**Server.** This **deletes** the temporary database for good. Only do it with `compose.test.yaml` in the line:

    cd ~/deploy
    docker compose -f compose.test.yaml down -v
    docker volume ls

**Check:** no volume with `deskdusk-test` in its name is left.

### 4b. Make the Neon database

1. Sign up at [neon.com](https://neon.com) and create a project. Choose **Postgres 17** (18 is chosen by default: change it, the
   backup tools here are version 17) and the region **AWS Asia Pacific (Singapore)**. The region can't be changed later.
2. Press **Connect** and turn **Connection pooling off**. Show the password and copy the address. It looks like:

       postgresql://USER:PASSWORD@ep-something.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require

3. Keep it somewhere private, such as a password manager. In 4c you cut it up like this:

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

### 4c. Every setting

**Server:** `nano ~/deploy/.env` opens a simple editor. Fill in the three `DATABASE_` settings and `BACKUP_DATABASE_URL` now. Save
with Ctrl+O, Enter; leave with Ctrl+X. No spaces around `=` and no quotes.

| Setting | What it does | Where to get it |
|---|---|---|
| `DATABASE_URL` | where the database is | 4b |
| `DATABASE_USERNAME` | database user | 4b |
| `DATABASE_PASSWORD` | database password | 4b |
| `JWT_SECRET` | signs logins and password links. Changing it logs everyone out | already filled in by 3a. A new one: `openssl rand -hex 32` |
| `WEB_URL` | the only website allowed to use the server (CORS), and the address in password links | `https://app.nsgspace.com`, no `/` at the end |
| `STRIPE_SECRET_KEY` | starts a card top-up. Empty = top-ups off | part 7, starts with `sk_test_` |
| `STRIPE_WEBHOOK_SECRET` | proves a payment message is from Stripe | part 7, starts with `whsec_` |
| `SPRING_PROFILES_ACTIVE` | `demo` = the 9 demo people. Empty = real use | you choose; see the warning at the top |
| `BACKUP_DATABASE_URL` | lets the backup read the database | 4b |

`PORT` also exists. Leave it out: the server uses 8080.

Cloudflare gets three more in part 8. These are **not secret**: they end up inside the app.

| Setting | What it does | Value |
|---|---|---|
| `VITE_API_MODE` | `http` = use the real server. Without it the app is the old prototype with pretend data | `http` |
| `VITE_API_URL` | where the server is | `https://api.nsgspace.com`, no `/api`, no `/` at the end |
| `NODE_VERSION` | the version of the build tool | `22` |

### 4d. Start with Neon

**Step 1. Server:** start only DeskDusk, not yet the HTTPS part.

    cd ~/deploy
    docker compose up -d --build api
    docker compose logs api | grep -iE "migrat|Started Desk"

**Check:** again `Successfully applied 2 migrations` and `Started DeskDuskApplication`. If it isn't there after a minute, read
`docker compose logs --tail 50 api`: usually one of the `DATABASE_` settings.

**Step 2. PowerShell**, with the tunnel (3d) open: repeat the health and login steps of 3e. **Check:** the same answers.

**Step 3. Server:** save a first backup, to see that this works too.

    docker compose run --rm backup

**Check:** `Saved /backups/deskdusk-....dump`.

## 5. DNS records: the domain owner does this

`nsgspace.com` is looked after at the nameservers `ns1` and `ns2.globaldomaingroup.com`. The owner logs in where the domain was
bought, opens its **DNS records**, and adds two. Add the first **now** and the second in **part 8**.

| When | Type | Name / Host | Value / Points to | TTL |
|---|---|---|---|---|
| Now | `A` | `api` | `SERVER-IP` (only the number) | 300, or automatic |
| Part 8c | `CNAME` | `app` | `YOUR-PROJECT.pages.dev` | 300, or automatic |

- Some sites want the full name (`api.nsgspace.com`) instead of `api`.
- **Don't change** any other record or the nameservers: the main website and email use them.
- Don't add an `AAAA` record. If the form offers a "proxy" or "CDN" option, turn it off for both.
- On 1 January 2027 neither name was in use, and no `CAA` record was blocking certificates.

**Check**, in PowerShell, after a few minutes: `nslookup api.nsgspace.com 8.8.8.8` shows `SERVER-IP`. Don't start part 6 before it
does: the HTTPS certificate depends on it.

## 6. Turn on HTTPS

**Step 1. Server:**

    cd ~/deploy
    docker compose up -d
    docker compose ps

This adds the second container, `caddy`. It gets the HTTPS certificate for `api.nsgspace.com`, renews it by itself, and passes
visitors on to `api`. Port 8080 stays closed.

**Check:** open `https://api.nsgspace.com/api/health`. It says `"status":"ok","database":"ok"` with a padlock. If not:

| You see | Look at |
|---|---|
| Nothing loads, or a timeout | the two firewalls (1c, 1e) and the DNS record (5) |
| A certificate warning | `docker compose logs caddy`. Usually the DNS record came too late: `docker compose restart caddy` |
| Error 502 | the server is still starting (wait a minute) or stopped: `docker compose logs api` |
| `"database":"unreachable"` | the three `DATABASE_` settings |

After changing `.env`, run `docker compose up -d` again.

## 7. Card top-ups: Stripe test mode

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
5. On the server, put both in `.env` (`nano ~/deploy/.env`), then `docker compose up -d`.

**Check** after part 8: top up S$10 with card `4242 4242 4242 4242`, any future date, any CVC. The balance goes up, and Stripe's
**Event deliveries** shows a `200`.

Stripe tries a failed test message only three times over a few hours. If the server was down longer, ask Stripe for the missed
payments since a day (safe to repeat):

    docker compose run --rm api topups reconcile 2027-01-01

## 8. Web app: Cloudflare Pages

### 8a. Send the code to GitHub without waking Netlify

This is the first and only part that needs GitHub: Cloudflare builds the web app from it. Netlify builds when `main` changes, or
when someone opens a pull request into `main`. The new site needs neither: it uses the branch `backend`.

1. Stop Netlify first, to be safe: open the site in Netlify, then **Project configuration > Developer settings > Continuous
   deployment > Build settings > Configure**, and set **Build status** to **Stopped builds**. The old site stays online.
2. On the same page, under **Branches and deploy contexts**, check that **Branch deploys** is **None**.
3. In PowerShell, in the project folder:

       git push origin backend

4. GitHub may now offer "Compare & pull request". **Don't press it.** Don't merge into `main` either.

**Check:** the `backend` branch is on GitHub, and Netlify's Deploys page shows nothing new.

### 8b. Make the project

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
| Environment variables | the three from 4c: `VITE_API_MODE`, `VITE_API_URL`, `NODE_VERSION` |

   Press **Save and Deploy**. The free plan has 500 builds a month.

### 8c. The address

1. When it is built: **Custom domains > Set up a custom domain**, type `app.nsgspace.com`, **Continue**. Do this **before** the DNS
   record, or visitors get error 522.
2. The domain owner now adds the `CNAME` from [part 5](#5-dns-records-the-domain-owner-does-this), with the project's real
   `.pages.dev` address. Wait until Cloudflare says **Active**.
3. **Settings > Build > Branch control**: set preview branches to **None**, so only `backend` is built.

**Check:** open `https://app.nsgspace.com`, log in as Ali with one tap, and refresh the page.

The `.pages.dev` address opens but can't log in. That is on purpose: see CORS below. After changing a variable, start a new
deployment (**Deployments**, retry the latest), because the values are built into the app.

### CORS: which website may use the server

Browsers ask the server which website may use it. DeskDusk answers with `WEB_URL` only (and the Android app). If the page opens
but every login says it can't reach the server, compare `WEB_URL` with the address bar, letter by letter. To check, in PowerShell:

    curl.exe -s -o NUL -D - -H "Origin: https://app.nsgspace.com" https://api.nsgspace.com/api/health

There must be a line `Access-Control-Allow-Origin: https://app.nsgspace.com`. With any other website in `Origin` the answer is 403.

## 9. Test a restart

**Server:** `sudo reboot`. Wait two minutes, then open `https://api.nsgspace.com/api/health` again. Docker starts with the server,
and both containers have `restart: unless-stopped`, so they come back by themselves, also after a crash.

The exception: containers you stopped yourself (`docker compose stop`) stay off until `docker compose up -d`.

## 10. Logs and everyday commands

**Server**, always in `~/deploy`:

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

## 11. Updates

**The server.** Changes to the database happen when the new version starts and can't be undone by going back to older code. That is
what the backup in step 1 is for.

Step 1, **Server:**

    cd ~/deploy
    docker compose run --rm backup

Step 2, **PowerShell** (the three lines from 1d first): build and copy again, as in part 2.

    $env:MAVEN_OPTS = "-Xmx512m"
    cd backend
    .\mvnw.cmd -B -q clean package "-Dmaven.test.skip=true"
    cd ..
    Copy-Item backend\target\deskdusk-backend-0.1.0.jar deploy\api\app.jar
    Test-Path deploy\.env
    scp -i $key -r deploy "${server}:"

`Test-Path` must say `False` before you run the last line. The server's own `.env` and backups stay as they are.

Step 3, **Server:**

    docker compose up -d --build
    docker image prune -f

The app is away for up to a minute. Then check `/api/health`.

**The web app** updates by itself after `git push origin backend` (PowerShell). When both changed, update the server first.

**The server's own software**, about once a month: `sudo apt update && sudo apt upgrade -y`, then `docker compose pull caddy`,
`docker compose up -d` and `sudo reboot`.

Netlify stays asleep as long as nobody changes `main`, opens a pull request into it, or activates builds again.

## 12. Backups

A backup holds personal data. Keep it private, never in Git.

**By hand:** `docker compose run --rm backup`. It says `Saved /backups/deskdusk-....dump`; the file is in
`~/deploy/backups`.

**Every night:** run `crontab -e` (choose nano) and add these two lines at the end. The server's clock is on UTC, so 19:00 is
3 a.m. in Singapore. The second line deletes copies older than 30 days.

    0 19 * * * cd ~/deploy && docker compose run --rm -T backup >> ~/backup.log 2>&1
    30 19 * * * find ~/deploy/backups -name '*.dump' -mtime +30 -delete

**A copy somewhere else, every week.** If Oracle takes the server back, the copies on it are gone too. In PowerShell, to a folder
**outside OneDrive**:

    mkdir -Force C:\deskdusk-backups
    scp -i $key "${server}:deploy/backups/*.dump" C:\deskdusk-backups\

Look at the dates: nothing warns you if a nightly backup fails. The reason would be in `~/backup.log`.

### Getting back to a backup

1. **Server:** `docker compose stop api`, so nothing changes meanwhile.
2. A mistake in the last hours: use Neon's own restore, to a **new branch** (free plan: about 6 hours back). Otherwise create a new,
   empty Neon database and, on your computer in **Git Bash** in the project folder:

       export RESTORE_DATABASE_URL='the address of the NEW database'
       bash deploy/scripts/db-restore.sh /c/deskdusk-backups/deskdusk-....dump

   It refuses a database that already has tables, and checks that every wallet matches its history. After a Neon restore, run that
   check yourself: `DATABASE_URL_TO_CHECK='the address' bash deploy/scripts/db-verify.sh`.
3. **Server:** put the new database in `.env` (all four database settings), then `docker compose up -d`.
4. Ask Stripe for payments made after the backup: `docker compose run --rm api topups reconcile 2027-01-01` (the day of the
   backup). Bookings and pantry orders made after the backup are lost.
5. Keep the old database for a while. Practise this every three months.

## 13. Switching to real use

Don't clean up the demo: start with an empty database.

1. Create a **new, empty** Neon database (4b).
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

`VM.Standard.E2.1.Micro` is also free, with 1 GB of memory. The steps are the same, because the jar works on every processor and the
image is built on the server: only `uname -m` says `x86_64` and the image says `amd64`. Memory will be very tight, most of all in
part 3, where the database runs there too. Before part 3, give it 2 GB of "swap" (disk used as extra memory).
**Server:**

    sudo fallocate -l 2G /swapfile
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

It will be slower. Prefer Ampere if you can get it.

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
  [publishing ports](https://docs.docker.com/engine/network/port-publishing/),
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
