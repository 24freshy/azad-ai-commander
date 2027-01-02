# Oracle Cloud Free worker host

## Purpose

Use an Oracle Cloud Always Free compute VM as an optional always-on Docker host for the existing isolated YouTube Agent Skill Runner. The existing Render Commander and PostgreSQL are unchanged. This is a deployment package, not proof that an Oracle VM has been provisioned.

## Free-tier and reliability notes

- Oracle Free Tier capacity, account eligibility, region availability and instance reclamation policies apply. Always Free is not an uptime SLA.
- Prefer an eligible Ampere A1 VM within the currently published Always Free allowance. Check the Oracle console's live allowance and availability before creating it.
- Do not enable paid upgrades, paid support, extra storage, or paid resources.
- Use an Ubuntu 22.04/24.04 image. Apply `workers/oracle-free/cloud-init.yaml` as instance user data.
- Keep the VM's public ingress restricted. Do not expose port 8080 directly.

## Deploy

1. Create an eligible Always Free VM in Oracle Cloud Console. This step requires the account owner to sign in and accept Oracle's terms; the Commander cannot create or accept an account on the user's behalf.
2. Use the cloud-init file above during VM creation. Permit SSH only from a trusted source in the Oracle network security list. Do not open TCP/8080.
3. SSH into the VM and clone this repository:
   `git clone https://github.com/24freshy/azad-ai-commander.git`
4. Enter `workers/oracle-free` and create a local secret file:
   `cp .env.example .env`
   Replace the placeholder with a newly generated random secret of at least 32 characters. Restrict it: `chmod 600 .env`. Never commit or send this secret in chat.
5. Start the runner:
   `docker compose up -d --build`
6. Confirm locally:
   `docker compose ps`
   `curl -fsS -H "Authorization: Bearer $RUNNER_TOKEN" http://127.0.0.1:8080/health`
   Load the variable in the shell securely from the local .env file before running the curl command; never print it.
7. Configure a DNS name and TLS reverse proxy (for example Caddy) to proxy HTTPS to `127.0.0.1:8080`. The Commander intentionally rejects plain HTTP and private URLs. Keep port 8080 private and expose only HTTPS/443.
8. In the Commander Connections setup, configure the public HTTPS runner URL and the same token using the existing encrypted integration setup. Do not put the token in a URL or source file.
9. Run the Commander YouTube Skill Runner verification. It must confirm the exact pinned revision and all nine tools before the module is considered connected.

## Security

- The runner accepts only nine fixed YouTube utility IDs and has no arbitrary shell endpoint.
- Keep Docker port 8080 bound to loopback.
- Restrict SSH ingress to a trusted IP/CIDR.
- Use TLS at the reverse proxy.
- Keep `.env` out of Git. Rotate the token if it is exposed.
- Do not grant YouTube upload scopes: this runner is analysis-only.
- Do not run other untrusted workloads on this VM.

## Recovery and maintenance

Docker uses `restart: unless-stopped`; the service starts after VM reboot. Check `docker compose logs --tail=100` and `docker compose ps` for failures. Update only after reviewing upstream pinning and passing repository CI.

## Not included

This VM does not yet host TimesFM, MoneyPrinterTurbo, Sellbird or Open Generative AI. Those have different runtime, storage, GPU and license requirements and must remain isolated. No Oracle resource has been created by this commit.
