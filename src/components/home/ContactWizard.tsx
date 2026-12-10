import { zodResolver } from "@hookform/resolvers/zod";
import { actions } from "astro:actions";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type SubmitEvent,
  type KeyboardEvent,
} from "react";
import { useForm } from "react-hook-form";

import { TOPIC_EVENT } from "@/components/home/contact/events";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, useFormField } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  budgetChoices,
  TOPIC_VALUES,
  topicChoices,
  validationMessages,
  wizardCopy as copy,
  type TopicValue,
} from "@/data/contact";
import {
  CONTACT_LIMITS,
  contactSchema,
  STEP_FIELDS,
  type ContactFormValues,
  type ContactRequest,
} from "@/lib/contact/schema";
import { cn } from "@/lib/utils";
import "@/styles/sections/contact.css";

/** Length of a step change, as in the mockup (`--ct-time`). */
const DURATION = 450;
const STEP_COUNT = 3;

const EMPTY: ContactFormValues = {
  topic: "",
  message: "",
  budget: "",
  name: "",
  email: "",
  company: "",
  website: "",
};

type FieldName = keyof ContactFormValues;
type Status = "idle" | "pending" | "failed";

interface Swap {
  box: HTMLElement;
  from: HTMLElement;
  to: HTMLElement;
  hide: (element: HTMLElement) => void;
  timer: number;
}

const showStep = (step: HTMLElement): void => step.classList.add("is-current");
const hideStep = (step: HTMLElement): void => step.classList.remove("is-current");
const showBlock = (block: HTMLElement): void => {
  block.hidden = false;
};
const hideBlock = (block: HTMLElement): void => {
  block.hidden = true;
};

function focusQuietly(element: HTMLElement | null | undefined): void {
  if (!element) {
    return;
  }
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
}

function isTopic(value: unknown): value is TopicValue {
  return typeof value === "string" && (TOPIC_VALUES as readonly string[]).includes(value);
}

/** Error line of a field, in the mockup's markup (it folds open and closed), wired by the form context. */
function FieldError({ fallback }: { fallback: string }) {
  const { error, formMessageId } = useFormField();
  return (
    <p className={cn("ct-error", error && "is-on")} id={formMessageId}>
      <span>
        <span className="ct-error__in">{error?.message || fallback}</span>
      </span>
    </p>
  );
}

function ArrowDisc() {
  return (
    <span className="btn-disc" aria-hidden="true">
      <svg className="ico">
        <use href="#i-arrow" />
      </svg>
      <svg className="ico">
        <use href="#i-arrow" />
      </svg>
    </span>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button className="ct-quiet ct-back" onClick={onClick}>
      <svg className="ico" aria-hidden="true">
        <use href="#i-arrow" />
      </svg>
      <span>{copy.back}</span>
    </Button>
  );
}

/**
 * Contact wizard: three steps on a card, each validated before the next one, a recap, then the request
 * is sent through the `contact.send` action. Every step is in the server-rendered HTML; the step changes
 * (slide, fade, height) are driven on the DOM exactly as in the mockup, React owns the answers.
 */
export default function ContactWizard() {
  const uid = useId();
  const ids = {
    topicLegend: `${uid}-topic`,
    budgetLabel: `${uid}-budget`,
  };

  const form = useForm<ContactFormValues, unknown, ContactRequest>({
    resolver: zodResolver(contactSchema),
    defaultValues: EMPTY,
    mode: "onSubmit",
  });
  const { clearErrors, getFieldState, getValues, reset, setValue, trigger, watch } = form;

  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  const deckRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);
  const messageRef = useRef<HTMLTextAreaElement | null>(null);

  const current = useRef(0);
  const sentRef = useRef(false);
  const running = useRef<Swap | null>(null);
  const lockTimer = useRef(0);
  const busy = useRef(false);

  const topic = watch("topic");
  const budget = watch("budget");
  const topicLabel = topicChoices.find((choice) => choice.value === topic)?.title ?? "";
  const budgetLabel = budgetChoices.find((choice) => choice.value === budget)?.label ?? "";

  const stepAt = (index: number): HTMLDivElement | null => stepRefs.current[index] ?? null;

  /* Swap two blocks inside a box: slide and fade, the box animating its height */
  const settle = useCallback((): void => {
    const run = running.current;
    if (!run) {
      return;
    }
    running.current = null;
    window.clearTimeout(run.timer);
    run.hide(run.from);
    run.from.removeAttribute("data-ct-anim");
    run.to.removeAttribute("data-ct-anim");
    run.box.style.height = "";
    run.box.classList.remove("is-moving");
  }, []);

  const swap = (
    box: HTMLElement,
    from: HTMLElement,
    to: HTMLElement,
    dir: number,
    show: (element: HTMLElement) => void,
    hide: (element: HTMLElement) => void,
  ): void => {
    settle();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      hide(from);
      show(to);
      return;
    }
    const before = box.getBoundingClientRect().height;
    box.style.setProperty("--ct-dir", String(dir));
    from.setAttribute("data-ct-anim", "out");
    show(to);
    to.setAttribute("data-ct-anim", "in");
    const after = box.getBoundingClientRect().height;
    box.style.height = `${before}px`;
    box.classList.add("is-moving");
    void box.offsetHeight;
    box.style.height = `${after}px`;
    from.setAttribute("data-ct-anim", "out-go");
    to.setAttribute("data-ct-anim", "in-go");
    running.current = { box, from, to, hide, timer: window.setTimeout(settle, DURATION + 30) };
  };

  /* For 450 ms after a change, the tap that triggered it cannot press anything else */
  const lock = (): void => {
    const card = cardRef.current;
    if (!card) {
      return;
    }
    card.classList.add("is-locked");
    window.clearTimeout(lockTimer.current);
    lockTimer.current = window.setTimeout(() => card.classList.remove("is-locked"), DURATION);
  };

  /* Keep the top of the card under the navigation bar when its content changes */
  const keepInView = (): void => {
    const card = cardRef.current;
    if (!card) {
      return;
    }
    const nav = document.querySelector(".nav");
    const limit = (nav ? nav.getBoundingClientRect().height : 0) + 16;
    const top = card.getBoundingClientRect().top;
    if (top < limit) {
      window.scrollBy({ top: top - limit, left: 0 });
    }
  };

  /* Once a choice is made, bring the button of the step into view and tick its arrow */
  const showAction = (): void => {
    const button = stepAt(current.current)?.querySelector<HTMLElement>(".btn");
    if (!button) {
      return;
    }
    const disc = button.querySelector<HTMLElement>(".btn-disc");
    if (disc) {
      disc.classList.remove("ct-cue");
      void disc.offsetWidth;
      disc.classList.add("ct-cue");
    }
    const gap = button.getBoundingClientRect().bottom + 24 - window.innerHeight;
    if (gap > 0 && gap < window.innerHeight * 0.6) {
      window.scrollBy({ top: gap, left: 0 });
    }
  };

  const go = (index: number, dir: number, quiet = false): void => {
    const view = viewRef.current;
    const from = stepAt(current.current);
    const to = stepAt(index);
    if (index === current.current || index < 0 || index > STEP_COUNT - 1 || !view || !from || !to) {
      return;
    }
    current.current = index;
    setStep(index);
    swap(view, from, to, dir, showStep, hideStep);
    lock();
    if (!quiet) {
      focusQuietly(to.querySelector<HTMLElement>(".ct-legend"));
    }
    keepInView();
  };

  /** Validates one step; returns the first field in error, or null. */
  const validateStep = async (index: number): Promise<FieldName | null> => {
    const fields = STEP_FIELDS[index] ?? [];
    const ok = await trigger([...fields]);
    if (ok) {
      return null;
    }
    return fields.find((name) => getFieldState(name).invalid) ?? fields[0] ?? null;
  };

  const focusField = (index: number, name: FieldName): void => {
    stepAt(index)?.querySelector<HTMLElement>(`[data-ct-field="${name}"]`)?.focus();
  };

  const send = async (): Promise<void> => {
    for (let index = 0; index < STEP_COUNT; index += 1) {
      const bad = await validateStep(index);
      if (bad) {
        if (index !== current.current) {
          go(index, -1, true);
        }
        focusField(index, bad);
        return;
      }
    }
    setStatus("pending");
    let failed = true;
    try {
      const { error } = await actions.contact.send(getValues());
      failed = !!error;
    } catch {
      failed = true;
    }
    if (failed) {
      setStatus("failed");
      return;
    }
    const stage = stageRef.current;
    const formElement = formRef.current;
    const done = doneRef.current;
    setStatus("idle");
    sentRef.current = true;
    setSent(true);
    if (stage && formElement && done) {
      swap(stage, formElement, done, 1, showBlock, hideBlock);
    }
    lock();
    focusQuietly(done?.querySelector<HTMLElement>(".ct-done__title"));
    keepInView();
  };

  const advance = async (): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    try {
      if (current.current === STEP_COUNT - 1) {
        await send();
        return;
      }
      const index = current.current;
      const bad = await validateStep(index);
      if (bad) {
        focusField(index, bad);
        return;
      }
      go(index + 1, 1);
    } finally {
      busy.current = false;
    }
  };

  const clearAll = (): void => {
    settle();
    reset(EMPTY);
    clearErrors();
    sentRef.current = false;
    setSent(false);
    setStatus("idle");
    const message = messageRef.current;
    if (message) {
      message.style.height = "";
      message.style.overflowY = "";
    }
    stepRefs.current.forEach((element, index) => element?.classList.toggle("is-current", index === 0));
    current.current = 0;
    setStep(0);
  };

  const restart = (): void => {
    const stage = stageRef.current;
    const formElement = formRef.current;
    const done = doneRef.current;
    clearAll();
    if (stage && formElement && done) {
      swap(stage, done, formElement, -1, showBlock, hideBlock);
    }
    lock();
    focusQuietly(stepAt(0)?.querySelector<HTMLElement>(".ct-legend"));
    keepInView();
  };

  /** An error leaves as soon as the answer becomes valid (it never appears while typing). */
  const recheck = (name: FieldName): void => {
    if (getFieldState(name).error) {
      void trigger(name);
    }
  };

  /* The textarea grows with its content, up to its max-height */
  const grow = (): void => {
    const message = messageRef.current;
    if (!message) {
      return;
    }
    const y = window.pageYOffset;
    message.style.height = "auto";
    const full = message.scrollHeight + (message.offsetHeight - message.clientHeight);
    const max = parseFloat(window.getComputedStyle(message).maxHeight) || 320;
    message.style.height = `${Math.min(full, max)}px`;
    message.style.overflowY = full > max ? "auto" : "hidden";
    if (window.pageYOffset !== y) {
      window.scrollTo({ top: y, left: 0, behavior: "instant" });
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void advance();
  };

  /* Enter in a single-line field or on a choice moves on; in the textarea it stays a line break */
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    const native = event.nativeEvent;
    if (
      event.key !== "Enter" ||
      native.isComposing ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      (target instanceof HTMLElement && target.matches(".ct-opt__input, .ct-chip__input"))
    ) {
      event.preventDefault();
      void advance();
    }
  };

  /* The guard of `lock()`: capture listeners on the card, before React's handlers */
  useEffect(() => {
    const card = cardRef.current;
    if (!card) {
      return undefined;
    }
    const guard = (event: Event): void => {
      if (
        card.classList.contains("is-locked") &&
        (event.type !== "click" || (event as MouseEvent).detail > 0)
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    card.addEventListener("mousedown", guard, true);
    card.addEventListener("click", guard, true);
    return () => {
      card.removeEventListener("mousedown", guard, true);
      card.removeEventListener("click", guard, true);
      window.clearTimeout(lockTimer.current);
      settle();
    };
  }, [settle]);

  /* Other sections preselect a project type: `[data-ct-topic="<value>"]` (caught by the section's script) */
  const applyTopicRef = useRef<(value: TopicValue) => void>(() => undefined);
  applyTopicRef.current = (value: TopicValue): void => {
    settle();
    const formElement = formRef.current;
    const done = doneRef.current;
    if (sentRef.current) {
      clearAll();
      if (done) done.hidden = true;
      if (formElement) formElement.hidden = false;
    }
    setValue("topic", value);
    clearErrors("topic");
    if (current.current !== 0) {
      const from = stepAt(current.current);
      const first = stepAt(0);
      if (from) hideStep(from);
      if (first) showStep(first);
      current.current = 0;
      setStep(0);
    }
  };

  useEffect(() => {
    const section = deckRef.current?.closest<HTMLElement>("#contact");
    if (!section) {
      return undefined;
    }
    const consume = (): void => {
      const pending = section.dataset.ctTopicPending;
      delete section.dataset.ctTopicPending;
      if (isTopic(pending)) {
        applyTopicRef.current(pending);
      }
    };
    consume();
    section.addEventListener(TOPIC_EVENT, consume);
    return () => section.removeEventListener(TOPIC_EVENT, consume);
  }, []);

  const pending = status === "pending";

  return (
    // The page's reveal script adds its `is-in` class to the deck, possibly before hydration.
    <div
      className="ct-deck"
      data-reveal=""
      style={{ "--d": ".08s" } as CSSProperties}
      data-ct-step={sent ? "done" : String(step + 1)}
      ref={deckRef}
      suppressHydrationWarning
    >
      <span className="ct-sheet ct-sheet--far" aria-hidden="true" />
      <span className="ct-sheet" aria-hidden="true" />
      <div className="ct-card" ref={cardRef}>
        <div className="ct-stage" ref={stageRef}>
          <Form {...form}>
            <form
              className="ct-form"
              id="ct-form"
              noValidate
              aria-labelledby="ct-title"
              ref={formRef}
              onSubmit={onSubmit}
              onKeyDown={onKeyDown}
            >
              <div className="ct-head">
                <p className="ct-count" id="ct-count" aria-live="polite" aria-atomic="true">
                  {copy.stepCount(step + 1, STEP_COUNT)}
                </p>
                <ol className="ct-progress" aria-hidden="true">
                  {Array.from({ length: STEP_COUNT }, (_, index) => (
                    <li key={index} className={index <= step ? "is-on" : undefined}>
                      <i />
                    </li>
                  ))}
                </ol>
              </div>

              <div className="ct-view" ref={viewRef}>
                {/* Step 1: project type */}
                <div
                  className="ct-step is-current"
                  ref={(element) => {
                    stepRefs.current[0] = element;
                  }}
                >
                  <FormField
                    control={form.control}
                    name="topic"
                    render={({ field }) => (
                      <fieldset className="ct-set">
                        <legend className="ct-legend display" tabIndex={-1} id={ids.topicLegend}>
                          {copy.steps.topic.legend}
                        </legend>
                        <FormItem>
                          <FormControl>
                            <RadioGroup
                              className="ct-options"
                              aria-labelledby={ids.topicLegend}
                              aria-required="true"
                              value={field.value}
                              onValueChange={(value) => {
                                field.onChange(value);
                                recheck("topic");
                                showAction();
                              }}
                            >
                              {topicChoices.map((choice, index) => (
                                <label className="ct-opt" key={choice.value}>
                                  <RadioGroupItem
                                    className="ct-opt__input"
                                    value={choice.value}
                                    aria-labelledby={`${uid}-t${index} ${uid}-h${index}`}
                                    data-ct-field={index === 0 ? "topic" : undefined}
                                  />
                                  <span className="ct-opt__box">
                                    <span className="ct-opt__text">
                                      <span className="ct-opt__title" id={`${uid}-t${index}`}>
                                        {choice.title}
                                      </span>
                                      <span className="ct-opt__hint" id={`${uid}-h${index}`}>
                                        {choice.hint}
                                      </span>
                                    </span>
                                    <span className="ct-opt__ring" aria-hidden="true">
                                      <svg className="ico">
                                        <use href="#i-check" />
                                      </svg>
                                    </span>
                                  </span>
                                </label>
                              ))}
                            </RadioGroup>
                          </FormControl>
                          <FieldError fallback={validationMessages.topic} />
                        </FormItem>
                      </fieldset>
                    )}
                  />
                  <div className="ct-nav">
                    <Button className="btn" onClick={() => void advance()}>
                      <span>{copy.next}</span>
                      <ArrowDisc />
                    </Button>
                  </div>
                </div>

                {/* Step 2: the project in a few lines, optional budget */}
                <div
                  className="ct-step"
                  ref={(element) => {
                    stepRefs.current[1] = element;
                  }}
                >
                  <fieldset className="ct-set">
                    <legend className="ct-legend display" tabIndex={-1}>
                      {copy.steps.project.legend}
                    </legend>
                    <div className="ct-fields">
                      <FormField
                        control={form.control}
                        name="message"
                        render={({ field }) => (
                          <FormItem className="ct-field">
                            <FormLabel className="ct-label">{copy.steps.project.messageLabel}</FormLabel>
                            <FormControl>
                              <Textarea
                                className="ct-input ct-input--area"
                                rows={4}
                                required
                                maxLength={CONTACT_LIMITS.messageMax}
                                data-ct-field="message"
                                name={field.name}
                                value={field.value}
                                onBlur={field.onBlur}
                                ref={(element) => {
                                  field.ref(element);
                                  messageRef.current = element;
                                }}
                                onChange={(event) => {
                                  field.onChange(event);
                                  recheck("message");
                                }}
                                onInput={grow}
                              />
                            </FormControl>
                            <FieldError fallback={validationMessages.message} />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="budget"
                        render={({ field }) => (
                          <FormItem className="ct-field">
                            <p className="ct-label" id={ids.budgetLabel}>
                              {copy.steps.project.budgetLabel}{" "}
                              <span className="ct-optional">{copy.optional}</span>
                            </p>
                            <FormControl>
                              <ToggleGroup
                                type="single"
                                className="ct-chips"
                                aria-labelledby={ids.budgetLabel}
                                value={field.value ?? ""}
                                onValueChange={(value: string) => field.onChange(value)}
                              >
                                {budgetChoices.map((choice, index) => (
                                  <label className="ct-chip" key={choice.value}>
                                    <ToggleGroupItem
                                      className="ct-chip__input"
                                      value={choice.value}
                                      aria-labelledby={`${uid}-b${index}`}
                                    />
                                    <span className="ct-chip__box">
                                      <span className="ct-chip__text" id={`${uid}-b${index}`}>
                                        {choice.label}
                                      </span>
                                    </span>
                                  </label>
                                ))}
                              </ToggleGroup>
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    </div>
                  </fieldset>
                  <div className="ct-nav">
                    <BackButton onClick={() => go(current.current - 1, -1)} />
                    <Button className="btn" onClick={() => void advance()}>
                      <span>{copy.next}</span>
                      <ArrowDisc />
                    </Button>
                  </div>
                </div>

                {/* Step 3: where to answer, recap, send */}
                <div
                  className="ct-step"
                  ref={(element) => {
                    stepRefs.current[2] = element;
                  }}
                >
                  <fieldset className="ct-set">
                    <legend className="ct-legend display" tabIndex={-1}>
                      {copy.steps.contact.legend}
                    </legend>
                    <div className="ct-fields">
                      <div className="ct-row">
                        <FormField
                          control={form.control}
                          name="name"
                          render={({ field }) => (
                            <FormItem className="ct-field">
                              <FormLabel className="ct-label">{copy.steps.contact.nameLabel}</FormLabel>
                              <FormControl>
                                <Input
                                  className="ct-input"
                                  type="text"
                                  autoComplete="name"
                                  autoCapitalize="words"
                                  enterKeyHint="next"
                                  required
                                  maxLength={CONTACT_LIMITS.nameMax}
                                  data-ct-field="name"
                                  {...field}
                                  onChange={(event) => {
                                    field.onChange(event);
                                    recheck("name");
                                  }}
                                />
                              </FormControl>
                              <FieldError fallback={validationMessages.name} />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem className="ct-field">
                              <FormLabel className="ct-label">{copy.steps.contact.emailLabel}</FormLabel>
                              <FormControl>
                                <Input
                                  className="ct-input"
                                  type="email"
                                  autoComplete="email"
                                  inputMode="email"
                                  spellCheck={false}
                                  enterKeyHint="send"
                                  required
                                  maxLength={CONTACT_LIMITS.emailMax}
                                  data-ct-field="email"
                                  {...field}
                                  onChange={(event) => {
                                    field.onChange(event);
                                    recheck("email");
                                  }}
                                />
                              </FormControl>
                              <FieldError fallback={validationMessages.email} />
                            </FormItem>
                          )}
                        />
                      </div>
                      <FormField
                        control={form.control}
                        name="company"
                        render={({ field }) => (
                          <FormItem className="ct-field">
                            <FormLabel className="ct-label">
                              {copy.steps.contact.companyLabel}{" "}
                              <span className="ct-optional">{copy.optional}</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                className="ct-input"
                                type="text"
                                autoComplete="organization"
                                enterKeyHint="send"
                                maxLength={CONTACT_LIMITS.companyMax}
                                data-ct-field="company"
                                {...field}
                                value={field.value ?? ""}
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                      <dl className="ct-recap">
                        <div className="ct-recap__row">
                          <dt>{copy.recap.topic}</dt>
                          <dd>
                            <span className="ct-recap__value">{topicLabel}</span>
                            <Button className="ct-link" onClick={() => go(0, -1)}>
                              {copy.recap.edit}
                              <span className="sr-only">{copy.recap.editTopicHint}</span>
                            </Button>
                          </dd>
                        </div>
                        <div className="ct-recap__row" hidden={!budgetLabel}>
                          <dt>{copy.recap.budget}</dt>
                          <dd>
                            <span className="ct-recap__value">{budgetLabel}</span>
                            <Button className="ct-link" onClick={() => go(1, -1)}>
                              {copy.recap.edit}
                              <span className="sr-only">{copy.recap.editBudgetHint}</span>
                            </Button>
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </fieldset>
                  <p className={cn("ct-error ct-failure", status === "failed" && "is-on")} role="alert">
                    <span>
                      <span className="ct-error__in">{status === "failed" ? copy.failure : ""}</span>
                    </span>
                  </p>
                  <div className="ct-send">
                    <BackButton onClick={() => go(current.current - 1, -1)} />
                    <Button
                      className="btn"
                      type="submit"
                      aria-busy={pending || undefined}
                      aria-disabled={pending || undefined}
                    >
                      <span>{pending ? copy.pending : copy.submit}</span>
                      <ArrowDisc />
                    </Button>
                    <p className="ct-note">{copy.note}</p>
                  </div>
                </div>
              </div>

              {/* Honeypot: off screen, out of the tab order, hidden from assistive technology */}
              <div className="ct-trap" aria-hidden="true">
                <label htmlFor={`${uid}-website`}>{copy.trapLabel}</label>
                <input
                  id={`${uid}-website`}
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  {...form.register("website")}
                />
              </div>
            </form>
          </Form>

          {/* Confirmation, shown in place of the wizard */}
          <div className="ct-done" hidden ref={doneRef}>
            <span className="ct-done__disc" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="34" height="34" focusable="false">
                <path d="m5 12.5 4.5 4.5L19 7.5" pathLength="1" />
              </svg>
            </span>
            <h3 className="ct-done__title display" tabIndex={-1}>
              {copy.done.title}
            </h3>
            <p className="ct-done__text">{copy.done.text}</p>
            <Button className="ct-link ct-link--lg" onClick={restart}>
              {copy.done.again}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
