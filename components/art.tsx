/** Pictures of the practice article and the end of the tutorial, in public/art. */
export const Art = ({ slot }: { slot: "shore" | "finale" }) => (
  <img className="art" src={`/art/${slot}.jpg`} alt="" />
);
