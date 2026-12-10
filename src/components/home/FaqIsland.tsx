import type { CSSProperties } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
}

interface Props {
  items: FaqEntry[];
}

/** Delay between the scroll reveals of two consecutive questions. */
const REVEAL_STEP_MS = 50;

/**
 * Questions: several answers can be open at once, the first one is open at the start, and the arrow,
 * Home and End keys move between the questions (Radix accordion, `type="multiple"`).
 * Every answer is rendered (`forceMount`): the styles fold the closed ones from `data-state`,
 * and show them all when the page runs without JavaScript.
 */
export default function FaqIsland({ items }: Props) {
  const first = items[0]?.id;
  return (
    <Accordion className="fq-list" type="multiple" defaultValue={first ? [first] : []}>
      {items.map((item, index) => {
        const questionId = `fq-q${index + 1}`;
        const answerId = `fq-a${index + 1}`;
        const delay = index > 0 ? ({ "--d": `${index * REVEAL_STEP_MS}ms` } as CSSProperties) : undefined;
        return (
          // The page's reveal script adds its `is-in` class to the item, possibly before hydration.
          <AccordionItem
            key={item.id}
            value={item.id}
            className="fq-item"
            data-reveal=""
            style={delay}
            suppressHydrationWarning
          >
            <AccordionHeader className="fq-q">
              <AccordionTrigger className="fq-btn" id={questionId} aria-controls={answerId}>
                <span className="fq-btn__text">{item.question}</span>
                <span className="fq-disc" aria-hidden="true">
                  <svg className="ico" focusable="false">
                    <use href="#i-plus" />
                  </svg>
                </span>
              </AccordionTrigger>
            </AccordionHeader>
            {/* The fold is a transition on `.fq-panel`. Radix switches the transition durations of its
                content element off while it measures it, so the content is the inner element: its only
                transition is a delay on `visibility`, which that leaves alone. */}
            <div className="fq-panel">
              <AccordionContent
                forceMount
                className="fq-panel__in"
                id={answerId}
                aria-labelledby={questionId}
              >
                <p>{item.answer}</p>
              </AccordionContent>
            </div>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
