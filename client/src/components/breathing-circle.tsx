import { motion } from "framer-motion";

interface BreathingCircleProps {
  phase: "inhale" | "exhale" | "idle";
  duration: number;
}

export function BreathingCircle({ phase, duration }: BreathingCircleProps) {
  const isIdle = phase === "idle";
  const isInhale = phase === "inhale";
  const targetScale = isIdle ? 1 : isInhale ? 1.35 : 0.75;

  return (
    <div className="relative w-72 h-72 flex items-center justify-center" data-testid="breathing-circle">
      <motion.div
        className="absolute rounded-full"
        style={{
          width: "320px",
          height: "320px",
          background:
            "radial-gradient(circle, hsl(175 55% 48% / 0.08), transparent 70%)",
        }}
        animate={{
          scale: targetScale * 1.4,
          opacity: isIdle ? 0.2 : isInhale ? 0.7 : 0.3,
        }}
        transition={{ duration, ease: "easeInOut" }}
      />

      <motion.div
        className="absolute rounded-full"
        style={{
          width: "260px",
          height: "260px",
          border: "1px solid hsl(175 55% 48% / 0.1)",
        }}
        animate={{ scale: targetScale * 1.2 }}
        transition={{ duration, ease: "easeInOut" }}
      />

      <motion.div
        className="absolute rounded-full"
        style={{
          width: "220px",
          height: "220px",
          border: "1px solid hsl(175 55% 48% / 0.18)",
        }}
        animate={{ scale: targetScale * 1.1 }}
        transition={{ duration, ease: "easeInOut" }}
      />

      <motion.div
        className="absolute rounded-full"
        style={{
          width: "170px",
          height: "170px",
          background:
            "radial-gradient(circle at 38% 38%, hsl(175 55% 48% / 0.45), hsl(175 55% 48% / 0.1))",
          boxShadow: `0 0 60px hsl(175 55% 48% / ${isIdle ? 0.1 : isInhale ? 0.35 : 0.15}), 0 0 120px hsl(175 55% 48% / ${isIdle ? 0.05 : 0.08}), inset 0 0 40px hsl(175 55% 48% / 0.08)`,
        }}
        animate={{ scale: targetScale }}
        transition={{ duration, ease: "easeInOut" }}
      />

      <motion.div
        className="absolute rounded-full"
        style={{
          width: "40px",
          height: "40px",
          background:
            "radial-gradient(circle, hsl(175 55% 48% / 0.6), hsl(175 55% 48% / 0.2))",
          boxShadow: "0 0 25px hsl(175 55% 48% / 0.4)",
        }}
        animate={{
          scale: isInhale ? 0.7 : isIdle ? 1 : 1.4,
          opacity: isInhale ? 0.9 : 0.4,
        }}
        transition={{ duration, ease: "easeInOut" }}
      />
    </div>
  );
}
