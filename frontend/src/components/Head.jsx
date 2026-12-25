import { useEffect } from 'react';
import { useSiteSettings } from '../lib/siteSettings';

export default function Head({ title, description }) {
  const s = useSiteSettings();
  const finalDescription = description || s.meta_description || '';

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  useEffect(() => {
    if (!finalDescription) return;
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) {
      tag = document.createElement('meta');
      tag.setAttribute('name', 'description');
      document.head.appendChild(tag);
    }
    tag.setAttribute('content', finalDescription);
  }, [finalDescription]);

  return null;
}