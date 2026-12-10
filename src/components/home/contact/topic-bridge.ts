// Runs on page load, before the wizard hydrates: marks the section as scripted (one step at a time)
// and catches the clicks on `[data-ct-topic]` anywhere in the page. The wizard reads the pending topic when
// it hydrates, and listens to the `ct-topic` event afterwards.
import { TOPIC_EVENT } from "@/components/home/contact/events";
import { TOPIC_VALUES, type TopicValue } from "@/data/contact";

const section = document.getElementById("contact");

function isTopic(value: string | undefined): value is TopicValue {
  return !!value && (TOPIC_VALUES as readonly string[]).includes(value);
}

if (section) {
  section.classList.add("is-live");
  document.addEventListener("click", (event) => {
    const trigger =
      event.target instanceof Element ? event.target.closest<HTMLElement>("[data-ct-topic]") : null;
    if (!trigger) {
      return;
    }
    const value = trigger.dataset.ctTopic;
    if (!isTopic(value)) {
      return;
    }
    section.dataset.ctTopicPending = value;
    section.dispatchEvent(new CustomEvent<TopicValue>(TOPIC_EVENT, { detail: value }));
    // Links to #contact scroll by themselves; anything else is brought to the section here.
    if (!trigger.closest("a[href]")) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  });
}
