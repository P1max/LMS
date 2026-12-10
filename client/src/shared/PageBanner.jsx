import React from 'react';

export default function PageBanner({ title, description, children }) {
  return <header className="page-banner">
    <div className="page-banner-copy">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {children && <div className="page-banner-actions">{children}</div>}
  </header>;
}
