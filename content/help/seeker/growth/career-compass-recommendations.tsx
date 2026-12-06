import {
  HelpProse,
  Callout,
  DashboardLink,
} from "@/components/feature/help/HelpProse";
import type { HelpArticleMeta } from "@/content/help/types";

export const meta: HelpArticleMeta = {
  slug: "career-compass-recommendations",
  title: "Career compass: how recommendations work",
  shortDescription:
    "One next step at a time, chosen from what your role needs. What the readiness ring means, how the next step is picked, and what the weekly goal counts.",
  category: "growth",
  keywords: [
    "career compass",
    "recommendations",
    "skills",
    "learning",
    "demand",
    "readiness",
    "next step",
    "weekly goal",
    "grow",
  ],
  related: [
    "learning-paths-and-proficiency",
    "adjacent-roles-and-skill-gaps",
    "how-search-ranking-works",
  ],
  surfaceLink: "/dashboard/grow",
  updatedAt: "2026-12-06",
};

export default function Article() {
  return (
    <HelpProse>
      <p>
        The Career compass answers one question: &ldquo;what should I do
        next to be ready for my role?&rdquo; It opens on a single next
        step. Everything else sits behind four tabs: Next step, Your
        route, My learning and Opportunities.
      </p>

      <h2>The readiness ring at the top</h2>
      <p>
        The ring reads something like{" "}
        <em>&ldquo;You cover 2 of 3 core skills for Cashier.&rdquo;</em>{" "}
        Core skills are the ones every employer assumes for the role.
        When the core is complete the ring moves on to the skills
        employers expect, and after that to the next-level routes. Your
        position among other people in your role and province appears
        under it only once that group has at least ten people; with
        fewer, a rank says nothing useful.
      </p>

      <h2>How the next step is chosen</h2>
      <ul>
        <li>
          <strong>What the role needs.</strong> Each role has a
          blueprint, reviewed by the Sebenza team: core skills, expected
          skills, and routes to the next level. Core gaps come first.
        </li>
        <li>
          <strong>Your gap.</strong> Skills already on your profile never
          appear. If the compass suggests something you can already do,
          tap <em>I already have this</em>: it is saved to your profile
          at level 3 of 5 and you can change the level in the Profile
          editor.
        </li>
        <li>
          <strong>Employer demand.</strong> Searches and hires by
          verified employers, plus the skills on open roles, sharpen the
          order as they come in. Searches by visitors and job seekers
          are not counted as employer demand.
        </li>
      </ul>

      <Callout type="info" title="How to prove it">
        <p>
          Most steps come with a plain way to show the skill: a line in
          your work experience, a number, a reference, a photo of your
          work. A skill an employer can check is worth more than one
          that is only listed.
        </p>
      </Callout>

      <h2>The weekly goal</h2>
      <p>
        A step is adding a skill to your learning list, starting it, or
        finishing it. Two steps make the week. Weeks in a row build a
        run; a quiet week only ends it once that week is over.
      </p>

      <h2>What if your steps look off</h2>
      <p>
        The usual reason is that the profession on your profile is not
        the work you actually do, so the compass is reading the wrong
        role. Fix it in the Profile editor and the route changes at
        once.
      </p>

      <DashboardLink href="/dashboard/grow">Open career compass</DashboardLink>
    </HelpProse>
  );
}
