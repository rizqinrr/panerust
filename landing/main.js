(() => {
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1. Mobile navigation drawer toggle
  const menuBtn = document.getElementById("mobile-menu-btn");
  const primaryNav = document.getElementById("primary-nav");
  if (menuBtn && primaryNav) {
    menuBtn.addEventListener("click", () => {
      const open = primaryNav.classList.toggle("is-open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.textContent = open ? "Close" : "Menu";
    });
    primaryNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        primaryNav.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
      });
    });
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && primaryNav.classList.contains("is-open")) {
        primaryNav.classList.remove("is-open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
      }
    });
  }

  // 2. Scroll-reveal via IntersectionObserver (one-shot, no loops)
  const revealTargets = document.querySelectorAll("[data-reveal]");
  const revealAll = () => {
    revealTargets.forEach((el) => el.classList.add("is-visible"));
    document.querySelectorAll(".footprint-fill").forEach((bar) => {
      const scale = bar.getAttribute("data-scale") || "1";
      bar.style.transform = `scaleX(${scale})`;
    });
  };

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          entry.target.querySelectorAll(".footprint-fill").forEach((bar) => {
            const scale = bar.getAttribute("data-scale") || "1";
            bar.style.transform = `scaleX(${scale})`;
          });
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.14, rootMargin: "0px 0px -32px 0px" },
    );
    revealTargets.forEach((el) => observer.observe(el));
  } else {
    revealAll();
  }

  // 3. Interactive Preview Tabs with sliding GPU indicator
  const previewTabs = Array.from(document.querySelectorAll(".preview-tab"));
  const previewPanels = Array.from(document.querySelectorAll(".preview-panel"));
  const tabIndicator = document.getElementById("preview-tab-indicator");

  previewTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const idx = Number(tab.getAttribute("data-tab-index") || "0");
      const targetId = tab.getAttribute("aria-controls");

      previewTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });

      if (tabIndicator) {
        tabIndicator.style.transform = `translateX(${idx * 100}%)`;
      }

      previewPanels.forEach((panel) => {
        const show = panel.id === targetId;
        panel.hidden = !show;
        panel.classList.toggle("is-active", show);
      });
    });
  });

  // 4. Live Telemetry Simulation with explicit Pause control (R-39)
  let simPaused = prefersReducedMotion;
  const simPauseBtn = document.getElementById("sim-pause-btn");
  const cpuVal = document.getElementById("sim-cpu-val");
  const cpuBar = document.getElementById("sim-cpu-bar");
  const tempVal = document.getElementById("sim-temp-val");
  const ramVal = document.getElementById("sim-ram-val");
  const ramBar = document.getElementById("sim-ram-bar");

  const telemetrySamples = [
    { cpu: 18.4, temp: 47.0, load: 0.34, ram: 1.9, ramRatio: 0.59 },
    { cpu: 24.1, temp: 48.5, load: 0.41, ram: 1.95, ramRatio: 0.61 },
    { cpu: 14.8, temp: 46.2, load: 0.29, ram: 1.88, ramRatio: 0.58 },
    { cpu: 31.6, temp: 50.1, load: 0.52, ram: 2.02, ramRatio: 0.63 },
  ];
  let sampleIdx = 0;

  const updatePauseUi = () => {
    if (!simPauseBtn) return;
    simPauseBtn.setAttribute("aria-pressed", String(simPaused));
    simPauseBtn.textContent = simPaused ? "Resume Live Sim" : "Pause Live Sim";
  };
  updatePauseUi();

  if (simPauseBtn) {
    simPauseBtn.addEventListener("click", () => {
      simPaused = !simPaused;
      updatePauseUi();
    });
  }

  window.setInterval(() => {
    if (simPaused || document.visibilityState !== "visible") return;
    sampleIdx = (sampleIdx + 1) % telemetrySamples.length;
    const s = telemetrySamples[sampleIdx];
    if (cpuVal) cpuVal.textContent = `${s.cpu.toFixed(1)}%`;
    if (cpuBar) cpuBar.style.transform = `scaleX(${s.cpu / 100})`;
    if (tempVal) tempVal.textContent = `Temp: ${s.temp.toFixed(1)}°C · Load ${s.load.toFixed(2)}`;
    if (ramVal) ramVal.textContent = `${s.ram.toFixed(2)} / 3.2 GiB`;
    if (ramBar) ramBar.style.transform = `scaleX(${s.ramRatio})`;
  }, 2400);

  // 5. Interactive Lenovo 60% Conservation Toggle
  const conservationBtn = document.getElementById("sim-conservation-btn");
  const limitBadge = document.getElementById("sim-limit-badge");
  const batStatus = document.getElementById("sim-bat-status");
  let conservationOn = true;

  if (conservationBtn) {
    conservationBtn.addEventListener("click", () => {
      conservationOn = !conservationOn;
      conservationBtn.setAttribute("aria-checked", String(conservationOn));
      conservationBtn.textContent = conservationOn ? "LIMIT 60% ON" : "LIMIT 60% OFF";
      conservationBtn.classList.toggle("btn-primary", conservationOn);
      conservationBtn.classList.toggle("btn-secondary", !conservationOn);

      if (limitBadge) {
        limitBadge.textContent = conservationOn ? "Limit 60% ON" : "Limit 60% OFF";
        limitBadge.className = `badge ${conservationOn ? "badge-sage" : "badge-amber"}`;
      }
      if (batStatus) {
        batStatus.textContent = conservationOn
          ? "60% · Not charging · ideapad_acpi"
          : "64% · Charging to 100% · ideapad_acpi";
      }
    });
  }

  // 6. Interactive Docker Preview Controls
  const restartBtn = document.getElementById("sim-restart-btn");
  const immichState = document.getElementById("sim-immich-state");
  const dockerNotice = document.getElementById("sim-docker-notice");

  if (restartBtn && immichState) {
    restartBtn.addEventListener("click", () => {
      restartBtn.disabled = true;
      restartBtn.textContent = "Restarting...";
      immichState.textContent = "restarting";
      immichState.className = "badge badge-amber";
      if (dockerNotice) dockerNotice.hidden = true;

      window.setTimeout(() => {
        immichState.textContent = "running";
        immichState.className = "badge badge-sage";
        restartBtn.disabled = false;
        restartBtn.textContent = "Restart";
      }, 1100);
    });
  }

  document.querySelectorAll("[data-sim-protected]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.getAttribute("data-sim-protected") || "container";
      if (dockerNotice) {
        dockerNotice.textContent = `Protected container guard: stopping "${name}" requires typing its exact name in the confirmation modal.`;
        dockerNotice.hidden = false;
      }
    });
  });

  // 7. Interactive Streaming Upload Simulation
  const uploadBtn = document.getElementById("sim-upload-btn");
  const cancelUploadBtn = document.getElementById("sim-upload-cancel");
  const uploadBox = document.getElementById("sim-upload-box");
  const uploadPct = document.getElementById("sim-upload-pct");
  const uploadBar = document.getElementById("sim-upload-bar");
  let uploadTimer = null;

  const resetUploadSim = () => {
    if (uploadTimer !== null) {
      window.clearInterval(uploadTimer);
      uploadTimer = null;
    }
    if (uploadBtn) uploadBtn.disabled = false;
    if (cancelUploadBtn) cancelUploadBtn.hidden = true;
  };

  if (uploadBtn && uploadBox && uploadPct && uploadBar && cancelUploadBtn) {
    uploadBtn.addEventListener("click", () => {
      let progress = 0;
      uploadBtn.disabled = true;
      cancelUploadBtn.hidden = false;
      uploadBox.hidden = false;
      uploadPct.textContent = "0%";
      uploadBar.style.transform = "scaleX(0)";

      uploadTimer = window.setInterval(() => {
        progress = Math.min(100, progress + 12);
        uploadPct.textContent = `${progress}%`;
        uploadBar.style.transform = `scaleX(${progress / 100})`;
        if (progress >= 100) {
          uploadPct.textContent = "100% (Saved)";
          resetUploadSim();
        }
      }, 240);
    });

    cancelUploadBtn.addEventListener("click", () => {
      resetUploadSim();
      uploadPct.textContent = "Canceled (temp file cleaned)";
      uploadBar.style.transform = "scaleX(0)";
    });
  }

  // 8. Architecture SVG Signal Flow Pause Toggle
  const flowBtn = document.getElementById("flow-pause-btn");
  const archSvg = document.getElementById("arch-svg");
  let flowPaused = prefersReducedMotion;

  if (flowBtn && archSvg) {
    const syncFlow = () => {
      archSvg.classList.toggle("is-paused", flowPaused);
      flowBtn.setAttribute("aria-pressed", String(flowPaused));
      flowBtn.textContent = flowPaused ? "Resume Signal Flow" : "Pause Signal Flow";
    };
    syncFlow();
    flowBtn.addEventListener("click", () => {
      flowPaused = !flowPaused;
      syncFlow();
    });
  }

  // 9. Quick Start Tabs & Copy-to-Clipboard
  const qsTabs = Array.from(document.querySelectorAll(".qs-tab"));
  const qsFilename = document.getElementById("qs-filename");
  const qsCopyBtn = document.getElementById("qs-copy-btn");
  let activePreId = "qs-install";

  qsTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const targetId = tab.getAttribute("data-qs-target") || "qs-install";
      activePreId = targetId;

      qsTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      });

      ["qs-install", "qs-local"].forEach((id) => {
        const pre = document.getElementById(id);
        if (pre) pre.hidden = id !== targetId;
      });

      if (qsFilename) {
        qsFilename.textContent =
          targetId === "qs-install" ? "bash · 1-line installer" : "bash · build from source";
      }
    });
  });

  if (qsCopyBtn) {
    qsCopyBtn.addEventListener("click", async () => {
      const pre = document.getElementById(activePreId);
      if (!pre) return;
      try {
        await navigator.clipboard.writeText(pre.textContent || "");
        qsCopyBtn.textContent = "Copied";
        window.setTimeout(() => {
          qsCopyBtn.textContent = "Copy Commands";
        }, 1600);
      } catch {
        qsCopyBtn.textContent = "Copy Failed";
        window.setTimeout(() => {
          qsCopyBtn.textContent = "Copy Commands";
        }, 1600);
      }
    });
  }
})();
