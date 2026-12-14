"use client";
import { AnimateLink } from "@/components/ui/animated";

import { AnimateButton } from "@/components/ui/animated";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import {
  TypingText,
  TypingTextCursor,
} from "@animate-ui/react/primitives/texts/typing";
import { ShopIcon } from "./icon";
import { HeroAtmosphere } from "./hero-atmosphere";
import "./hero-slider.css";

const slides = [
  {
    video: "/brand/banner-video-1.mp4",
    eyebrow: "A BOOKISH KIND OF HAPPINESS",
    lead: "Good books.",
    typed: "Brighter Days.",
    description:
      "A story to get lost in. A moment just for you. Discover books that make the everyday feel a little extraordinary.",
    cta: "Find Your Next Read",
    href: "/books",
    label: "The reading room",
    note: "A little escape.\nA whole new world.",
  },
  {
    video: "/brand/banner-video-2.mp4",
    eyebrow: "FOR THE CURIOUS & THE DREAMERS",
    lead: "Find a story.",
    typed: "Find yourself.",
    description:
      "Fresh perspectives, independent voices, and the kind of stories that stay with you long after the last page.",
    cta: "Explore New Arrivals",
    href: "#new-this-week",
    label: "Your next chapter",
    note: "One more page.\nOne more possibility.",
  },
] as const;
const duration = 8000;

export function HeroSlider() {
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const playing = visible && !reduced && !paused;
  const active = !focused && playing;
  const slide = slides[index];
  useEffect(() => {
    videos.current.forEach((video, position) => {
      if (!video) return;
      if (position === index && playing) {
        void video.play().catch(() => {
          // Browsers may block autoplay even for muted background videos.
        });
      } else {
        video.pause();
      }
    });
  }, [index, playing]);
  useEffect(() => {
    const element = section.current;
    if (!element) return;
    let intersecting = true;
    const sync = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      duration,
    );
    return () => clearInterval(timer);
  }, [active]);
  function move(direction: number) {
    setIndex(
      (current) => (current + direction + slides.length) % slides.length,
    );
  }
  return (
    <section
      ref={section}
      className="pine-home-hero pine-hero-slider"
      aria-label="Featured bookshop stories"
      aria-roledescription="carousel"
      tabIndex={0}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          move(1);
        }
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          move(-1);
        }
      }}
      data-slide={index + 1}
      data-rotation={active ? "playing" : "paused"}
    >
      <div className="pine-slider-images" aria-hidden="true">
        {slides.map((item, position) => (
          <div
            key={item.video}
            className={`pine-slider-image ${position === index ? "is-current" : ""}`}
          >
            <video
              ref={(element) => {
                videos.current[position] = element;
              }}
              src={item.video}
              autoPlay={position === index && playing}
              muted
              loop
              playsInline
              preload={position === index ? "auto" : "metadata"}
              tabIndex={-1}
            />
          </div>
        ))}
      </div>
      <div className="pine-slider-shade" />
      <div className="pine-slider-glow" aria-hidden="true" />
      <HeroAtmosphere />
      <div className="pine-container pine-slider-content">
        <div key={slide.label} className="pine-slider-copy">
          <span className="pine-slider-eyebrow">
            <span />
            {slide.eyebrow}
          </span>
          <h1 className="pine-slider-heading">
            <span className="pine-sr-only">Good Books. Brighter Days.</span>
            <span aria-hidden="true" className="pine-slider-lead">
              {slide.lead}
            </span>
            <span aria-hidden="true" className="pine-typewriter">
              <span className="pine-type-reserve">{slide.typed}</span>
              <TypingText
                data-pine-ui="typing"
                className="pine-type-line"
                text={slide.typed}
                duration={65}
                delay={200}
                holdDelay={2000}
                loop
              >
                <TypingTextCursor
                  className="pine-type-caret"
                  style={{
                    height: ".76em",
                    width: 2,
                    transform: "translateY(.03em)",
                  }}
                />
              </TypingText>
            </span>
          </h1>
          <p className="pine-slider-description">{slide.description}</p>
          <div className="pine-hero-buttons">
            <AnimateLink
              href={slide.href}
              className="pine-button pine-button-gold"
            >
              {slide.cta}
              <ShopIcon name="arrow" size={19} />
            </AnimateLink>
            <AnimateLink
              href="#our-story"
              className="pine-button pine-slider-story"
            >
              Our Story
              <ShopIcon name="arrow" size={17} />
            </AnimateLink>
          </div>
        </div>
        <div className="pine-slider-benefits">
          {[
            ["book", "Stories worth keeping"],
            ["leaf", "Independent voices"],
            ["heart", "A love of reading"],
          ].map(([icon, text]) => (
            <span key={text}>
              <ShopIcon name={icon} size={21} />
              {text}
            </span>
          ))}
        </div>
      </div>
      {/* <div className="pine-slider-note" aria-hidden="true">
        <ShopIcon name="leaf" size={23} />
        <span>{slide.note}</span>
        <small>PINE BOOK PUBLISHING</small>
      </div> */}
      <div className="pine-container pine-slider-controls">
        <AnimateButton
          type="button"
          className="pine-slider-pause"
          aria-label={
            paused
              ? "Play banner videos and slideshow"
              : "Pause banner videos and slideshow"
          }
          aria-pressed={paused}
          onClick={() => setPaused((current) => !current)}
        >
          <span aria-hidden="true">{paused ? "▶" : "Ⅱ"}</span>
        </AnimateButton>
        <div className="pine-slider-tabs" aria-label="Choose a featured story">
          {slides.map((item, position) => (
            <AnimateButton
              type="button"
              key={item.label}
              aria-label={`Show ${item.label}`}
              aria-current={position === index ? "true" : undefined}
              onClick={() => setIndex(position)}
              className={position === index ? "is-current" : ""}
            >
              <span className="pine-slider-tab-line" />
              <span>{item.label}</span>
            </AnimateButton>
          ))}
        </div>
      </div>
      <span
        className="pine-sr-only"
        aria-live={active ? "off" : "polite"}
        aria-atomic="true"
      >
        Story {index + 1} of {slides.length}: {slide.lead} {slide.typed}{" "}
      </span>
    </section>
  );
}
