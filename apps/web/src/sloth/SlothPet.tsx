import "./slothPet.css";

/**
 * Sloth's pet: the sloth from Sloth's icon, hanging from its branch below the chat header and
 * swinging slowly. It only decorates, so it takes no clicks and is hidden from screen readers.
 */
export function SlothPet({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;
  return (
    <div className="sloth-pet" aria-hidden="true">
      <svg viewBox="120 250 780 570" width="88" height="64" focusable="false">
        <defs>
          <radialGradient id="sloth-pet-fur" cx="0.35" cy="0.3" r="0.85">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.6" stopColor="#ececec" />
            <stop offset="1" stopColor="#c9c9c9" />
          </radialGradient>
          <linearGradient id="sloth-pet-branch" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#cfcfcf" />
          </linearGradient>
        </defs>
        <rect
          className="sloth-pet-line"
          x="135"
          y="285"
          width="750"
          height="72"
          rx="36"
          fill="url(#sloth-pet-branch)"
        />
        <g className="sloth-pet-body">
          <path
            className="sloth-pet-line"
            fill="url(#sloth-pet-fur)"
            d="M262 292 C272 262 334 258 352 288 L346 420 C344 472 362 528 396 528 C426 528 442 500 456 462 L528 300 C544 262 610 258 626 292 L592 452 C612 402 682 386 742 400 C822 420 872 500 852 580 C838 640 792 672 742 690 C690 722 650 792 540 802 C400 816 250 762 202 640 C176 580 184 500 210 430 Z"
          />
          <ellipse cx="652" cy="520" rx="52" ry="38" transform="rotate(-18 652 520)" fill="#111" />
          <ellipse cx="782" cy="516" rx="50" ry="37" transform="rotate(18 782 516)" fill="#111" />
          <path
            d="M626 528 Q652 498 678 522 M756 522 Q782 498 808 528"
            stroke="#f4f4f4"
            strokeWidth="13"
            strokeLinecap="round"
            fill="none"
          />
          <ellipse cx="717" cy="548" rx="19" ry="13" fill="#111" />
          <path
            d="M686 574 Q717 602 752 577"
            stroke="#111"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </svg>
    </div>
  );
}
