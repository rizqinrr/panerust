use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
pub struct EnvFieldSpec {
    pub key: &'static str,
    pub label: &'static str,
    pub default_value: &'static str,
    pub secret: bool,
    pub required: bool,
    pub help: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct AppTemplate {
    pub id: &'static str,
    pub name: &'static str,
    pub category: &'static str,
    pub summary: &'static str,
    pub image: &'static str,
    pub default_tag: &'static str,
    pub tag_options: &'static [&'static str],
    pub default_port: u16,
    pub container_port: u16,
    pub has_workspace: bool,
    pub workspace_mount_hint: &'static str,
    pub connection_hint: &'static str,
    pub env_fields: &'static [EnvFieldSpec],
}

pub fn all_templates() -> &'static [AppTemplate] {
    TEMPLATES
}

pub fn find_template(id: &str) -> Option<&'static AppTemplate> {
    TEMPLATES.iter().find(|t| t.id == id)
}

pub fn repo_url_for(id: &str) -> &'static str {
    match id {
        "php" => "https://github.com/php/php-src",
        "nodejs" => "https://github.com/nodejs/node",
        "python" => "https://github.com/python/cpython",
        "nginx" => "https://github.com/nginx/nginx",
        "caddy" => "https://github.com/caddyserver/caddy",
        "postgres" => "https://github.com/postgres/postgres",
        "mysql" => "https://github.com/mysql/mysql-server",
        "mariadb" => "https://github.com/MariaDB/server",
        "redis" => "https://github.com/redis/redis",
        "phpmyadmin" => "https://github.com/phpmyadmin/phpmyadmin",
        "adminer" => "https://github.com/vrana/adminer",
        "uptime-kuma" => "https://github.com/louislam/uptime-kuma",
        "n8n" => "https://github.com/n8n-io/n8n",
        "wordpress" => "https://github.com/WordPress/WordPress",
        "nextcloud" => "https://github.com/nextcloud/server",
        "immich" => "https://github.com/immich-app/immich",
        _ => "https://github.com",
    }
}

static TEMPLATES: &[AppTemplate] = &[
    // --- Runtimes & Web Servers ---
    AppTemplate {
        id: "php",
        name: "PHP Web Runtime",
        category: "Runtimes",
        summary: "Isolated PHP + Apache container with a mounted host web root ready for immediate PHP hosting.",
        image: "php",
        default_tag: "8.4-apache",
        tag_options: &["8.4-apache", "8.5-apache", "8.3-apache"],
        default_port: 8081,
        container_port: 80,
        has_workspace: true,
        workspace_mount_hint: "/var/www/html",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[],
    },
    AppTemplate {
        id: "nodejs",
        name: "Node.js Runtime",
        category: "Runtimes",
        summary: "Official Node.js LTS Alpine runtime with mounted /app folder and customizable startup command.",
        image: "node",
        default_tag: "26-alpine",
        tag_options: &["26-alpine", "24-alpine", "22-alpine"],
        default_port: 3001,
        container_port: 3000,
        has_workspace: true,
        workspace_mount_hint: "/app",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[EnvFieldSpec {
            key: "START_CMD",
            label: "Start Command",
            default_value: "node index.js",
            secret: false,
            required: true,
            help: "Command executed inside /app when container starts.",
        }],
    },
    AppTemplate {
        id: "python",
        name: "Python Runtime",
        category: "Runtimes",
        summary: "Official Python slim runtime with mounted /app directory and starter HTTP server.",
        image: "python",
        default_tag: "3.14-slim",
        tag_options: &["3.14-slim", "3.12-slim"],
        default_port: 8001,
        container_port: 8000,
        has_workspace: true,
        workspace_mount_hint: "/app",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[EnvFieldSpec {
            key: "START_CMD",
            label: "Start Command",
            default_value: "python app.py",
            secret: false,
            required: true,
            help: "Command executed inside /app (e.g. python app.py or uvicorn main:app --host 0.0.0.0 --port 8000).",
        }],
    },
    AppTemplate {
        id: "nginx",
        name: "Nginx Static / Web",
        category: "Runtimes",
        summary: "Lightweight Nginx web server serving static HTML/React/Vue builds from a mounted folder.",
        image: "nginx",
        default_tag: "stable-alpine",
        tag_options: &["stable-alpine", "mainline-alpine"],
        default_port: 8082,
        container_port: 80,
        has_workspace: true,
        workspace_mount_hint: "/usr/share/nginx/html",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[],
    },
    AppTemplate {
        id: "caddy",
        name: "Caddy Web Server",
        category: "Runtimes",
        summary: "Modern web server and reverse proxy with automatic HTTPS and clean Caddyfile config.",
        image: "caddy",
        default_tag: "2-alpine",
        tag_options: &["2-alpine", "2"],
        default_port: 8083,
        container_port: 80,
        has_workspace: true,
        workspace_mount_hint: "/usr/share/caddy",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[],
    },
    // --- Databases & Cache ---
    AppTemplate {
        id: "postgres",
        name: "PostgreSQL",
        category: "Databases",
        summary: "Relational database with persistent volume, healthcheck, and auto-generated credentials.",
        image: "postgres",
        default_tag: "18-alpine",
        tag_options: &["18-alpine", "17-alpine", "19-alpine"],
        default_port: 5432,
        container_port: 5432,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@<HOST>:<PORT>/${POSTGRES_DB}",
        env_fields: &[
            EnvFieldSpec {
                key: "POSTGRES_USER",
                label: "Username",
                default_value: "postgres",
                secret: false,
                required: true,
                help: "Superuser account name.",
            },
            EnvFieldSpec {
                key: "POSTGRES_PASSWORD",
                label: "Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated secure password.",
            },
            EnvFieldSpec {
                key: "POSTGRES_DB",
                label: "Database Name",
                default_value: "app_db",
                secret: false,
                required: true,
                help: "Initial database created on first boot.",
            },
        ],
    },
    AppTemplate {
        id: "mysql",
        name: "MySQL",
        category: "Databases",
        summary: "Official MySQL 8.4 LTS production database with persistent storage and healthcheck.",
        image: "mysql",
        default_tag: "8.4",
        tag_options: &["8.4", "9"],
        default_port: 3306,
        container_port: 3306,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "mysql://${MYSQL_USER}:${MYSQL_PASSWORD}@<HOST>:<PORT>/${MYSQL_DATABASE}",
        env_fields: &[
            EnvFieldSpec {
                key: "MYSQL_ROOT_PASSWORD",
                label: "Root Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated MySQL root password.",
            },
            EnvFieldSpec {
                key: "MYSQL_DATABASE",
                label: "Database Name",
                default_value: "app_db",
                secret: false,
                required: true,
                help: "Initial schema name.",
            },
            EnvFieldSpec {
                key: "MYSQL_USER",
                label: "App Username",
                default_value: "appuser",
                secret: false,
                required: true,
                help: "Non-root application user.",
            },
            EnvFieldSpec {
                key: "MYSQL_PASSWORD",
                label: "App Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated application password.",
            },
        ],
    },
    AppTemplate {
        id: "mariadb",
        name: "MariaDB",
        category: "Databases",
        summary: "MariaDB 11.8 LTS drop-in MySQL-compatible database optimized for low overhead.",
        image: "mariadb",
        default_tag: "11.8",
        tag_options: &["11.8", "10.11"],
        default_port: 3307,
        container_port: 3306,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "mysql://${MARIADB_USER}:${MARIADB_PASSWORD}@<HOST>:<PORT>/${MARIADB_DATABASE}",
        env_fields: &[
            EnvFieldSpec {
                key: "MARIADB_ROOT_PASSWORD",
                label: "Root Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated MariaDB root password.",
            },
            EnvFieldSpec {
                key: "MARIADB_DATABASE",
                label: "Database Name",
                default_value: "app_db",
                secret: false,
                required: true,
                help: "Initial database name.",
            },
            EnvFieldSpec {
                key: "MARIADB_USER",
                label: "App Username",
                default_value: "appuser",
                secret: false,
                required: true,
                help: "Non-root application user.",
            },
            EnvFieldSpec {
                key: "MARIADB_PASSWORD",
                label: "App Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated application password.",
            },
        ],
    },
    AppTemplate {
        id: "redis",
        name: "Redis",
        category: "Databases",
        summary: "In-memory cache and message broker with AOF persistence and password authentication.",
        image: "redis",
        default_tag: "8-alpine",
        tag_options: &["8-alpine", "7-alpine"],
        default_port: 6379,
        container_port: 6379,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "redis://:${REDIS_PASSWORD}@<HOST>:<PORT>/0",
        env_fields: &[EnvFieldSpec {
            key: "REDIS_PASSWORD",
            label: "Auth Password",
            default_value: "",
            secret: true,
            required: true,
            help: "Passed to --requirepass.",
        }],
    },
    // --- Admin & DB Tools ---
    AppTemplate {
        id: "phpmyadmin",
        name: "phpMyAdmin",
        category: "Admin Tools",
        summary: "Web administration interface for MySQL and MariaDB servers.",
        image: "phpmyadmin/phpmyadmin",
        default_tag: "5.2",
        tag_options: &["5.2", "5-fpm-alpine"],
        default_port: 8084,
        container_port: 80,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[EnvFieldSpec {
            key: "PMA_HOST",
            label: "Target DB Host",
            default_value: "host.docker.internal",
            secret: false,
            required: true,
            help: "Hostname or IP of your MySQL/MariaDB server.",
        }],
    },
    AppTemplate {
        id: "adminer",
        name: "Adminer",
        category: "Admin Tools",
        summary: "Ultra-lightweight single UI for managing PostgreSQL, MySQL, MariaDB, and SQLite.",
        image: "adminer",
        default_tag: "latest",
        tag_options: &["latest", "standalone"],
        default_port: 8085,
        container_port: 8080,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[],
    },
    // --- Self-Hosted Apps ---
    AppTemplate {
        id: "uptime-kuma",
        name: "Uptime Kuma",
        category: "Apps",
        summary: "Self-hosted status monitoring for HTTP, TCP, DNS, and Docker services.",
        image: "louislam/uptime-kuma",
        default_tag: "2",
        tag_options: &["2", "2-slim"],
        default_port: 3002,
        container_port: 3001,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[],
    },
    AppTemplate {
        id: "n8n",
        name: "n8n Automation",
        category: "Apps",
        summary: "Visual workflow automation tool with webhook triggers and API integrations.",
        image: "n8nio/n8n",
        default_tag: "2",
        tag_options: &["2", "latest"],
        default_port: 5678,
        container_port: 5678,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[EnvFieldSpec {
            key: "N8N_SECURE_COOKIE",
            label: "Secure Cookie (HTTPS only)",
            default_value: "false",
            secret: false,
            required: false,
            help: "Keep false when accessing via plain HTTP IP:PORT; set true behind HTTPS reverse proxy.",
        }],
    },
    AppTemplate {
        id: "wordpress",
        name: "WordPress + MariaDB",
        category: "Apps",
        summary: "Complete WordPress CMS stack paired with a dedicated MariaDB 11.8 LTS database.",
        image: "wordpress",
        default_tag: "latest",
        tag_options: &["latest", "php8.4-apache"],
        default_port: 8086,
        container_port: 80,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[
            EnvFieldSpec {
                key: "WORDPRESS_DB_NAME",
                label: "Database Name",
                default_value: "wordpress",
                secret: false,
                required: true,
                help: "WordPress database name.",
            },
            EnvFieldSpec {
                key: "WORDPRESS_DB_USER",
                label: "Database User",
                default_value: "wpuser",
                secret: false,
                required: true,
                help: "Database username.",
            },
            EnvFieldSpec {
                key: "WORDPRESS_DB_PASSWORD",
                label: "Database Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated database password.",
            },
        ],
    },
    AppTemplate {
        id: "nextcloud",
        name: "Nextcloud + MariaDB",
        category: "Apps",
        summary: "Self-hosted cloud drive, file sync, and collaboration suite with MariaDB 11.8 LTS and Redis.",
        image: "nextcloud",
        default_tag: "stable-apache",
        tag_options: &["stable-apache", "34-apache", "latest"],
        default_port: 8087,
        container_port: 80,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[
            EnvFieldSpec {
                key: "NEXTCLOUD_DB_NAME",
                label: "Database Name",
                default_value: "nextcloud",
                secret: false,
                required: true,
                help: "Nextcloud database name.",
            },
            EnvFieldSpec {
                key: "NEXTCLOUD_DB_USER",
                label: "Database User",
                default_value: "ncuser",
                secret: false,
                required: true,
                help: "Database username.",
            },
            EnvFieldSpec {
                key: "NEXTCLOUD_DB_PASSWORD",
                label: "Database Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated database password.",
            },
        ],
    },
    AppTemplate {
        id: "immich",
        name: "Immich Photos",
        category: "Apps",
        summary: "Self-hosted photo and video backup with AI search (recommended 2+ GB RAM).",
        image: "ghcr.io/immich-app/immich-server",
        default_tag: "release",
        tag_options: &["release", "v2"],
        default_port: 2283,
        container_port: 2283,
        has_workspace: false,
        workspace_mount_hint: "",
        connection_hint: "http://<HOST>:<PORT>",
        env_fields: &[
            EnvFieldSpec {
                key: "DB_DATABASE_NAME",
                label: "Database Name",
                default_value: "immich",
                secret: false,
                required: true,
                help: "Immich PostgreSQL database name.",
            },
            EnvFieldSpec {
                key: "DB_USERNAME",
                label: "Database User",
                default_value: "postgres",
                secret: false,
                required: true,
                help: "PostgreSQL username.",
            },
            EnvFieldSpec {
                key: "DB_PASSWORD",
                label: "Database Password",
                default_value: "",
                secret: true,
                required: true,
                help: "Auto-generated PostgreSQL password.",
            },
        ],
    },
];

const LOGGING_BLOCK: &str = "    logging:\n      driver: json-file\n      options:\n        max-size: \"10m\"\n        max-file: \"3\"\n";

pub fn render_compose_yaml(
    tpl: &AppTemplate,
    slug: &str,
    tag: &str,
    host_port: u16,
    env: &HashMap<String, String>,
) -> String {
    let image = format!("{}:{}", tpl.image, tag);
    let container_name = format!("panerust-app-{}", slug);

    let yaml = match tpl.id {
        "php" => format!(
            "services:\n  app:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    ports:\n      - \"{host_port}:80\"\n    volumes:\n      - ./workspace:/var/www/html\n"
        ),
        "nodejs" => {
            let cmd = env
                .get("START_CMD")
                .map(|s| s.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("node index.js");
            format!(
                "services:\n  app:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    working_dir: /app\n    command: sh -c {cmd:?}\n    environment:\n      PORT: \"3000\"\n    ports:\n      - \"{host_port}:3000\"\n    volumes:\n      - ./workspace:/app\n"
            )
        }
        "python" => {
            let cmd = env
                .get("START_CMD")
                .map(|s| s.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or("python app.py");
            format!(
                "services:\n  app:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    working_dir: /app\n    command: sh -c {cmd:?}\n    environment:\n      PORT: \"8000\"\n    ports:\n      - \"{host_port}:8000\"\n    volumes:\n      - ./workspace:/app\n"
            )
        }
        "nginx" => format!(
            "services:\n  app:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    ports:\n      - \"{host_port}:80\"\n    volumes:\n      - ./workspace:/usr/share/nginx/html:ro\n"
        ),
        "caddy" => format!(
            "services:\n  app:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    ports:\n      - \"{host_port}:80\"\n    volumes:\n      - ./workspace:/usr/share/caddy:ro\n      - caddy_data:/data\n      - caddy_config:/config\nvolumes:\n  caddy_data:\n  caddy_config:\n"
        ),
        "postgres" => format!(
            "services:\n  db:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - \"{host_port}:5432\"\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U $${{POSTGRES_USER:-postgres}}\"]\n      interval: 10s\n      timeout: 5s\n      retries: 5\nvolumes:\n  pgdata:\n"
        ),
        "mysql" => format!(
            "services:\n  db:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - \"{host_port}:3306\"\n    volumes:\n      - mysqldata:/var/lib/mysql\n    healthcheck:\n      test: [\"CMD\", \"mysqladmin\", \"ping\", \"-h\", \"localhost\"]\n      interval: 10s\n      timeout: 5s\n      retries: 5\nvolumes:\n  mysqldata:\n"
        ),
        "mariadb" => format!(
            "services:\n  db:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - \"{host_port}:3306\"\n    volumes:\n      - mariadbdata:/var/lib/mysql\n    healthcheck:\n      test: [\"CMD\", \"healthcheck.sh\", \"--connect\", \"--innodb_initialized\"]\n      interval: 10s\n      timeout: 5s\n      retries: 5\nvolumes:\n  mariadbdata:\n"
        ),
        "redis" => format!(
            "services:\n  redis:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    command: sh -c 'redis-server --appendonly yes --requirepass \"$$REDIS_PASSWORD\"'\n    ports:\n      - \"{host_port}:6379\"\n    volumes:\n      - redisdata:/data\nvolumes:\n  redisdata:\n"
        ),
        "phpmyadmin" => format!(
            "services:\n  phpmyadmin:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    extra_hosts:\n      - \"host.docker.internal:host-gateway\"\n    ports:\n      - \"{host_port}:80\"\n"
        ),
        "adminer" => format!(
            "services:\n  adminer:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    extra_hosts:\n      - \"host.docker.internal:host-gateway\"\n    ports:\n      - \"{host_port}:8080\"\n"
        ),
        "uptime-kuma" => format!(
            "services:\n  uptime-kuma:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    ports:\n      - \"{host_port}:3001\"\n    volumes:\n      - uptime_data:/app/data\nvolumes:\n  uptime_data:\n"
        ),
        "n8n" => format!(
            "services:\n  n8n:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    env_file:\n      - .env\n    ports:\n      - \"{host_port}:5678\"\n    volumes:\n      - n8n_data:/home/node/.n8n\nvolumes:\n  n8n_data:\n"
        ),
        "wordpress" => format!(
            "services:\n  db:\n    image: mariadb:11.8\n    container_name: {container_name}-db\n    restart: unless-stopped\n    environment:\n      MARIADB_DATABASE: ${{WORDPRESS_DB_NAME}}\n      MARIADB_USER: ${{WORDPRESS_DB_USER}}\n      MARIADB_PASSWORD: ${{WORDPRESS_DB_PASSWORD}}\n      MARIADB_RANDOM_ROOT_PASSWORD: \"1\"\n    volumes:\n      - wp_db:/var/lib/mysql\n  wordpress:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    depends_on:\n      - db\n    environment:\n      WORDPRESS_DB_HOST: db:3306\n      WORDPRESS_DB_NAME: ${{WORDPRESS_DB_NAME}}\n      WORDPRESS_DB_USER: ${{WORDPRESS_DB_USER}}\n      WORDPRESS_DB_PASSWORD: ${{WORDPRESS_DB_PASSWORD}}\n    ports:\n      - \"{host_port}:80\"\n    volumes:\n      - wp_html:/var/www/html\nvolumes:\n  wp_db:\n  wp_html:\n"
        ),
        "nextcloud" => format!(
            "services:\n  db:\n    image: mariadb:11.8\n    container_name: {container_name}-db\n    restart: unless-stopped\n    command: --transaction-isolation=READ-COMMITTED --binlog-format=ROW\n    environment:\n      MARIADB_DATABASE: ${{NEXTCLOUD_DB_NAME}}\n      MARIADB_USER: ${{NEXTCLOUD_DB_USER}}\n      MARIADB_PASSWORD: ${{NEXTCLOUD_DB_PASSWORD}}\n      MARIADB_RANDOM_ROOT_PASSWORD: \"1\"\n    volumes:\n      - nc_db:/var/lib/mysql\n  redis:\n    image: redis:8-alpine\n    container_name: {container_name}-redis\n    restart: unless-stopped\n  nextcloud:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    depends_on:\n      - db\n      - redis\n    environment:\n      MYSQL_HOST: db\n      MYSQL_DATABASE: ${{NEXTCLOUD_DB_NAME}}\n      MYSQL_USER: ${{NEXTCLOUD_DB_USER}}\n      MYSQL_PASSWORD: ${{NEXTCLOUD_DB_PASSWORD}}\n      REDIS_HOST: redis\n    ports:\n      - \"{host_port}:80\"\n    volumes:\n      - nc_html:/var/www/html\nvolumes:\n  nc_db:\n  nc_html:\n"
        ),
        "immich" => format!(
            "services:\n  redis:\n    image: redis:8-alpine\n    container_name: {container_name}-redis\n    restart: unless-stopped\n  database:\n    image: ghcr.io/immich-app/postgres:19-vectorchord1.5.0\n    container_name: {container_name}-db\n    restart: unless-stopped\n    environment:\n      POSTGRES_PASSWORD: ${{DB_PASSWORD}}\n      POSTGRES_USER: ${{DB_USERNAME}}\n      POSTGRES_DB: ${{DB_DATABASE_NAME}}\n      POSTGRES_INITDB_ARGS: \"--data-checksums\"\n    volumes:\n      - immich_db:/var/lib/postgresql/data\n  immich-machine-learning:\n    image: ghcr.io/immich-app/immich-machine-learning:{tag}\n    container_name: {container_name}-ml\n    restart: unless-stopped\n    volumes:\n      - immich_model_cache:/cache\n  immich-server:\n    image: {image}\n    container_name: {container_name}\n    restart: unless-stopped\n    depends_on:\n      - redis\n      - database\n    environment:\n      DB_HOSTNAME: database\n      DB_USERNAME: ${{DB_USERNAME}}\n      DB_PASSWORD: ${{DB_PASSWORD}}\n      DB_DATABASE_NAME: ${{DB_DATABASE_NAME}}\n      REDIS_HOSTNAME: redis\n    ports:\n      - \"{host_port}:2283\"\n    volumes:\n      - immich_upload:/data\nvolumes:\n  immich_db:\n  immich_upload:\n  immich_model_cache:\n"
        ),
        _ => String::new(),
    };
    yaml.replace(
        "    restart: unless-stopped\n",
        &format!("    restart: unless-stopped\n{LOGGING_BLOCK}"),
    )
}

pub fn starter_file_for(template_id: &str, name: &str) -> Option<(&'static str, String)> {
    match template_id {
        "php" => Some((
            "index.php",
            format!(
                "<?php\necho '<h1>PaneRust PHP Runtime: {}</h1>';\necho '<p>PHP ' . phpversion() . '</p>';\n",
                name
            ),
        )),
        "nodejs" => Some((
            "index.js",
            format!(
                "const http = require('http');\nconst port = process.env.PORT || 3000;\nhttp.createServer((req, res) => {{\n  res.writeHead(200, {{ 'Content-Type': 'text/plain' }});\n  res.end('PaneRust Node.js Runtime ({}) running on ' + process.version + '\\n');\n}}).listen(port, '0.0.0.0', () => console.log('Listening on', port));\n",
                name
            ),
        )),
        "python" => Some((
            "app.py",
            format!(
                "import os, sys\nfrom http.server import HTTPServer, BaseHTTPRequestHandler\n\nclass Handler(BaseHTTPRequestHandler):\n    def do_GET(self):\n        self.send_response(200)\n        self.end_headers()\n        self.wfile.write(f'PaneRust Python Runtime ({}) on Python {{sys.version.split()[0]}}\\n'.encode())\n\nport = int(os.environ.get('PORT', '8000'))\nprint(f'Listening on {{port}}', flush=True)\nHTTPServer(('0.0.0.0', port), Handler).serve_forever()\n",
                name
            ),
        )),
        "nginx" | "caddy" => Some((
            "index.html",
            format!(
                "<!doctype html>\n<html><head><meta charset=\"utf-8\"><title>{}</title></head>\n<body style=\"font-family:sans-serif;padding:2rem\"><h1>{}</h1><p>Managed by PaneRust App Templates.</p></body></html>\n",
                name, name
            ),
        )),
        _ => None,
    }
}
