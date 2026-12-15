/* Blue Radiance Marine Company, site interactions (no dependencies) */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----- Navigation: solid state + read progress ----- */
  var nav = document.querySelector('.nav');
  if (nav) {
    var progress = nav.querySelector('.nav-progress');
    var ticking = false;
    var update = function () {
      if (!nav.classList.contains('is-solid')) {
        nav.classList.toggle('is-scrolled', window.scrollY > 24);
      }
      if (progress) {
        var max = document.documentElement.scrollHeight - window.innerHeight;
        progress.style.setProperty('--p', max > 0 ? (window.scrollY / max).toFixed(4) : 0);
      }
      ticking = false;
    };
    update();
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
  }

  /* ----- Mobile menu ----- */
  var burger = document.querySelector('.nav-burger');
  var menu = document.getElementById('mobileMenu');
  if (burger && menu) {
    var setMenu = function (open) {
      burger.setAttribute('aria-expanded', String(open));
      menu.classList.toggle('is-open', open);
      document.body.style.overflow = open ? 'hidden' : '';
    };
    burger.addEventListener('click', function () {
      setMenu(burger.getAttribute('aria-expanded') !== 'true');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setMenu(false);
    });
  }

  /* ----- Scroll reveals -----
     Failsafe: whatever happens, everything is revealed within 3s. The hidden
     start-state only exists while html.js is set, so content is never lost. */
  var revealables = document.querySelectorAll('.reveal, .media-reveal');
  var revealAll = function () {
    revealables.forEach(function (el) { el.classList.add('in-view'); });
  };
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    revealables.forEach(function (el) { io.observe(el); });
    setTimeout(revealAll, 3000);
  } else {
    revealAll();
  }

  /* ----- Image drift -----
     The slow zoom only runs while the image is actually on screen, and it
     restarts every time the image comes back. Without this it played once
     at page load, so scrolling away and returning showed a frozen frame.
     Keeping it off-screen-paused also saves compositing work on long pages. */
  var drifters = document.querySelectorAll('.frame, .cta-media');
  if (drifters.length && 'IntersectionObserver' in window && !reduceMotion) {
    var dio = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        /* Toggling the class tears the animation down and rebuilds it,
           which is what makes it start from the beginning again. */
        entry.target.classList.toggle('in-sight', entry.isIntersecting);
      });
    }, { threshold: 0.05 });
    drifters.forEach(function (el) { dio.observe(el); });
  }

  /* ----- Counters ----- */
  var counters = document.querySelectorAll('[data-count]');
  if (counters.length) {
    var runCounter = function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10);
      if (reduceMotion) { el.textContent = String(target); return; }
      var t0 = null;
      var dur = 1400;
      var step = function (ts) {
        if (!t0) t0 = ts;
        var p = Math.min((ts - t0) / dur, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(target * eased));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if ('IntersectionObserver' in window) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            runCounter(entry.target);
            cio.unobserve(entry.target);
          }
        });
      }, { threshold: 0.6 });
      counters.forEach(function (el) { cio.observe(el); });
    } else {
      counters.forEach(runCounter);
    }
  }

  /* ----- Contact form: validate, then open a pre-filled email ----- */
  var form = document.getElementById('contactForm');
  if (form) {
    var statusBox = document.getElementById('formStatus');

    /* Pre-select service when arriving from a service page (?service=…).
       Links carry a slug, vessel-chartering, so the address bar does not show
       the %20 that a space becomes. Both sides are slugged before comparing,
       which means the older ?service=Vessel%20Chartering links still work:
       they are already out in sent email and indexed pages. */
    var slug = function (v) {
      return String(v).toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    };
    var params = new URLSearchParams(window.location.search);
    var svc = params.get('service');
    var select = form.querySelector('select[name="service"]');
    if (svc && select) {
      var want = slug(svc);
      Array.prototype.forEach.call(select.options, function (opt) {
        if (opt.value && slug(opt.value) === want) select.value = opt.value;
      });
    }

    var setInvalid = function (field, invalid) {
      var wrap = field.closest('.field');
      if (wrap) wrap.classList.toggle('invalid', invalid);
      field.setAttribute('aria-invalid', String(invalid));
      return !invalid;
    };

    var validate = function () {
      var ok = true;
      form.querySelectorAll('[required]').forEach(function (field) {
        var valid = field.value.trim() !== '';
        if (valid && field.type === 'email') {
          valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value.trim());
        }
        ok = setInvalid(field, !valid) && ok;
      });
      return ok;
    };

    /* ------------------------------------------------------------------
       WHERE INQUIRIES GO
       Inquiries are POSTed to a Cloudflare Worker which sends the email
       through Microsoft Graph as operations@theblueradiance.com, using an app
       registration in the Blue Radiance Microsoft 365 tenant. The mail comes
       from Blue Radiance's own tenant, no third-party form service receives
       the data, and nothing is stored anywhere.

       Source: github.com/BLUE-RADIANCE-MARINE/br-contact-api
       Notes:  .github/CONTACT-FORM.md

       Until the URL is set the form falls back to opening the visitor's mail
       app. That fallback does NOT deliver anything on its own; the visitor
       still has to press Send.

       The request is sent as text/plain so the browser treats it as a CORS
       "simple request" and skips the OPTIONS preflight. The body is still
       JSON; the function parses it either way.
       ------------------------------------------------------------------ */
    var ENDPOINT = 'https://br-contact-form.br-contact-form.workers.dev';
    var INBOX    = 'operations@theblueradiance.com';

    var val = function (name) {
      var f = form.querySelector('[name="' + name + '"]');
      return f ? f.value.trim() : '';
    };
    var buildSubject = function () {
      return 'Website inquiry, ' + (val('service') || 'General') +
             (val('company') ? ', ' + val('company') : '');
    };
    var buildBody = function () {
      return [
        'Inquiry submitted via theblueradiance.com',
        '',
        'Name:    ' + val('name'),
        'Company: ' + (val('company') || '-'),
        'Email:   ' + val('email'),
        'Phone:   ' + (val('phone') || '-'),
        'Service: ' + val('service'),
        '',
        'Requirement:',
        val('message')
      ].join('\n');
    };
    var mailtoHref = function () {
      return 'mailto:' + INBOX + '?subject=' + encodeURIComponent(buildSubject()) +
             '&body=' + encodeURIComponent(buildBody());
    };
    var say = function (kind, html) {
      statusBox.className = 'form-status ' + kind;
      statusBox.innerHTML = html;
    };

    /* Status messages come from data-msg-* on the form when present, so the
       Arabic page can supply its own without forking this file. */
    var msg = function (key, fallback) {
      return form.getAttribute('data-msg-' + key) || fallback;
    };

    /* ------------------------------------------------------------------
       Cloudflare Turnstile.

       The widget injects a hidden input named cf-turnstile-response into the
       form it sits in, so the token is read from there rather than from a
       callback. A token is single-use and expires, so the widget is reset
       after every attempt, successful or not: without that, a second send
       from the same page replays a spent token and the server rejects it.
       ------------------------------------------------------------------ */
    var captchaToken = function () {
      var f = form.querySelector('[name="cf-turnstile-response"]');
      return f ? f.value : '';
    };
    var resetCaptcha = function () {
      try {
        if (window.turnstile && typeof window.turnstile.reset === 'function') {
          window.turnstile.reset();
        }
      } catch (err) { /* widget not ready; nothing to reset */ }
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validate()) {
        say('error', msg('incomplete', 'Please complete the highlighted fields before sending.'));
        return;
      }

      /* Honeypot, real people never fill this. A checkbox always reports
         value "on", so it must be read via .checked, not .value. */
      var trap = form.querySelector('[name="botcheck"]');
      if (trap && (trap.type === 'checkbox' ? trap.checked : trap.value)) return;

      var btn = form.querySelector('button[type="submit"]');
      var label = btn ? btn.querySelector('span') : null;
      var original = label ? label.textContent : '';

      /* No endpoint configured yet, degrade, never break. */
      if (!ENDPOINT) {
        /* Show the message BEFORE attempting the mail app. Assigning a mailto
           the browser cannot handle silently halts the rest of the handler,
           which is why the old form appeared to do nothing at all. */
        say('error',
          'Please send your requirement to ' +
          '<a href="mailto:' + INBOX + '">' + INBOX + '</a> or call ' +
          '<a href="tel:+966136633697">+966 13 663 3697</a>. ' +
          '<a href="' + mailtoHref() + '">Open a pre-filled email</a>.');
        return;
      }

      /* No token yet. The widget runs in interaction-only mode, so there is
         usually nothing on screen to complete: either it is still working or a
         blocker has stopped it loading. Say so plainly rather than letting the
         server answer 403, which would look like a fault on our side. */
      var token = captchaToken();
      if (!token) {
        say('error', msg('captcha',
          'The security check has not finished yet. Please wait a moment and send again. ' +
          'If it keeps happening, email <a href="mailto:' + INBOX + '">' + INBOX + '</a>.'));
        return;
      }

      if (btn) { btn.disabled = true; }
      if (label) { label.textContent = 'Sending…'; }
      say('', '');

      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({
          subject: buildSubject(),
          name: val('name'),
          company: val('company') || '-',
          email: val('email'),
          phone: val('phone') || '-',
          service: val('service'),
          message: val('message'),
          body: buildBody(),
          turnstileToken: token,
          page: window.location.href,
          submitted: new Date().toISOString()
        })
      })
      /* A Logic App Response action returning 200 with no body is a perfectly
         good success signal, so fall back to the HTTP status when the body is
         not JSON. */
      .then(function (r) {
        return r.json().then(
          function (j) { return (j && typeof j.success !== 'undefined') ? j : { success: r.ok }; },
          function () { return { success: r.ok }; }
        );
      })
      .then(function (data) {
        if (data && data.success) {
          form.reset();
          say('success', msg('sent',
            'Thank you, your inquiry has been sent to our operations team. ' +
            'We respond around the clock and will be in touch shortly.'));
          return;
        }
        /* The server distinguishes a failed human check from a flood guard, so
           the person is told which one it was and what to do about it. Both are
           recoverable; neither is an outage. */
        if (data && data.error === 'captcha') {
          say('error', msg('captcha',
            'The security check did not go through. Please wait a moment and send again. ' +
            'If it keeps happening, email <a href="mailto:' + INBOX + '">' + INBOX + '</a>.'));
          return;
        }
        if (data && data.error === 'rate') {
          say('error', msg('toomany',
            'That is a few messages in a short time. Please wait a few minutes and try again, ' +
            'or email <a href="mailto:' + INBOX + '">' + INBOX + '</a> if it is urgent.'));
          return;
        }
        throw new Error((data && data.message) || 'Submission rejected');
      })
      .catch(function () {
        say('error', msg('failed',
          'We could not send that just now. Please email ' +
          '<a href="mailto:' + INBOX + '">' + INBOX + '</a> or call ' +
          '<a href="tel:+966136633697">+966 13 663 3697</a>, ' +
          '<a href="' + mailtoHref() + '">open a pre-filled email</a>.'));
      })
      .then(function () {
        /* Always issue a fresh token: the one just used is spent either way. */
        resetCaptcha();
        if (btn) { btn.disabled = false; }
        if (label) { label.textContent = original; }
      });
    });

    form.addEventListener('input', function (e) {
      if (e.target.matches('[required]')) setInvalid(e.target, false);
    });
  }

  /* ======================================================================
     Intro curtain
     ----------------------------------------------------------------------
     The overlay is shown by the inline script in the page head, before
     anything paints, so there is no flash of the hero underneath. All this
     does is let the visitor out early and remember that they have seen it.

     The CSS dismisses the overlay on its own, so none of this is load
     bearing: if this file never arrives the curtain still lifts.
     ====================================================================== */
  var intro = document.getElementById('intro');
  if (intro) {
    try { sessionStorage.setItem('br-intro', '1'); } catch (err) { /* private mode */ }

    var closeIntro = function () {
      if (intro.classList.contains('is-done')) return;
      intro.classList.add('is-done');
      window.setTimeout(function () {
        document.documentElement.classList.remove('intro-on');
        if (intro.parentNode) intro.parentNode.removeChild(intro);
      }, 420);
    };

    /* Any sign of intent skips it. Nobody should have to wait out an
       animation to read the page. */
    intro.addEventListener('click', closeIntro);
    window.addEventListener('keydown', closeIntro, { once: true });
    window.addEventListener('wheel', closeIntro, { once: true, passive: true });
    window.addEventListener('touchstart', closeIntro, { once: true, passive: true });

    /* Matches the CSS: 2.05s delay plus a 0.72s fade. */
    window.setTimeout(function () {
      document.documentElement.classList.remove('intro-on');
      if (intro.parentNode) intro.parentNode.removeChild(intro);
    }, 2850);
  }

  /* ======================================================================
     Cookie consent, gating analytics
     ----------------------------------------------------------------------
     Nothing is loaded and no cookie is set until the visitor accepts. That
     is the whole point of the banner: declining has to actually mean
     something, or the notice is decoration.

     ANALYTICS_ID is empty until a Google Analytics property exists. While
     it is empty the site genuinely sets no cookies, so the banner is not
     shown at all rather than making a claim that is not true.
     ====================================================================== */
  var ANALYTICS_ID = 'G-9LV09CSE43';            /* e.g. 'G-XXXXXXXXXX' */
  var CONSENT_KEY = 'br-consent';
  var CONSENT_VERSION = '1';

  var readConsent = function () {
    try {
      var raw = localStorage.getItem(CONSENT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      /* A choice made against an older notice is not a choice about this
         one, so ask again when the notice changes. */
      return parsed && parsed.v === CONSENT_VERSION ? parsed : null;
    } catch (err) { return null; }
  };
  var writeConsent = function (granted) {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({
        v: CONSENT_VERSION, granted: granted, at: new Date().toISOString()
      }));
    } catch (err) { /* storage blocked; the banner simply returns next visit */ }
  };

  var loadAnalytics = function () {
    if (!ANALYTICS_ID || window.__brAnalytics) return;
    window.__brAnalytics = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    /* No advertising signals: this is traffic measurement, nothing more. */
    gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied',
      ad_personalization: 'denied', analytics_storage: 'granted'
    });
    gtag('config', ANALYTICS_ID, { anonymize_ip: true });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ANALYTICS_ID);
    document.head.appendChild(s);
  };

  var COPY = {
    en: {
      head: 'Cookies',
      body: 'We would like to set analytics cookies to understand which pages are read and how visitors reach us. Nothing is set unless you accept, and we do not use cookies for advertising. See our <a href="{p}">Privacy &amp; Cookies</a> notice.',
      ok: 'Accept', no: 'Decline'
    },
    ar: {
      head: 'ملفات تعريف الارتباط',
      body: 'نود استخدام ملفات تعريف ارتباط تحليلية لمعرفة الصفحات التي تُقرأ وكيفية وصول الزوار إلينا. لا يتم تعيين أي ملف ما لم توافقوا، ولا نستخدمها لأغراض إعلانية. اطّلعوا على <a href="{p}">إشعار الخصوصية وملفات تعريف الارتباط</a>.',
      ok: 'أوافق', no: 'أرفض'
    }
  };

  var showBanner = function () {
    var isAr = document.documentElement.lang === 'ar';
    var t = isAr ? COPY.ar : COPY.en;
    /* The notice is a sibling in both directories, so one relative path
       serves the English page and the Arabic one. */
    var policy = 'privacy';

    var box = document.createElement('aside');
    box.className = 'ck';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', t.head);
    box.innerHTML =
      '<div class="ck-h">' + t.head + '</div>' +
      '<p class="ck-t">' + t.body.replace('{p}', policy) + '</p>' +
      '<div class="ck-btns">' +
        '<button type="button" class="ck-btn ck-ok">' + t.ok + '</button>' +
        '<button type="button" class="ck-btn ck-no">' + t.no + '</button>' +
      '</div>';
    document.body.appendChild(box);
    window.requestAnimationFrame(function () { box.classList.add('is-in'); });

    var close = function () {
      box.classList.remove('is-in');
      window.setTimeout(function () {
        if (box.parentNode) box.parentNode.removeChild(box);
      }, 460);
    };
    box.querySelector('.ck-ok').addEventListener('click', function () {
      writeConsent(true); loadAnalytics(); close();
    });
    box.querySelector('.ck-no').addEventListener('click', function () {
      writeConsent(false); close();
    });
  };

  if (ANALYTICS_ID) {
    var choice = readConsent();
    if (choice && choice.granted) loadAnalytics();
    else if (!choice) showBanner();
  }

  /* Lets the privacy page offer a way to change the decision later, which
     consent is not valid without. */
  window.brResetConsent = function () {
    try { localStorage.removeItem(CONSENT_KEY); } catch (err) {}
    window.location.reload();
  };
})();
