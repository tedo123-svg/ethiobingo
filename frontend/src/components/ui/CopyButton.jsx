'use client';
import { useState } from 'react';
import { FaCopy, FaCheck } from 'react-icons/fa';
import toast from 'react-hot-toast';

/**
 * Copy-to-clipboard button (with optional inline value display) for numbers like agent TeleBirr accounts.
 */
export default function CopyButton({ value, label = 'TeleBirr number', showText = true, className = '' }) {
  const [copied, setCopied] = useState(false);

  if (!value) return null;

  const handleCopy = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(value));
      } else {
        const el = document.createElement('textarea');
        el.value = String(value);
        el.setAttribute('readonly', '');
        el.style.position = 'absolute';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      toast.success(`${label} copied!`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
        copied
          ? 'text-green-400 bg-green-500/10 border border-green-500/30'
          : 'text-gold-400 hover:text-gold-300 bg-navy-800 hover:bg-navy-700 border border-navy-600 hover:border-gold-500/40'
      } ${showText ? 'px-2.5 py-1 text-xs font-semibold' : 'p-1.5 text-xs'} ${className}`}
    >
      {showText && <span className="select-all font-mono">{value}</span>}
      {copied ? <FaCheck size={11} /> : <FaCopy size={11} />}
    </button>
  );
}
