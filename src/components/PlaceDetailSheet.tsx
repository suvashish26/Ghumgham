import {
  ArrowUpRight,
  Bookmark,
  Car,
  ChevronLeft,
  Clock,
  Coffee,
  MapPin,
  Star,
  TreeDeciduous,
  Users,
  Utensils,
} from 'lucide-react';
import type { PlaceRecord, RouteLeg } from '../../shared/types.js';
import { VenueEditorialArt } from './EditorialMedia.js';

interface PlaceDetailSheetProps {
  place: PlaceRecord;
  legInfo?: RouteLeg;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (place: PlaceRecord) => void;
}

export function PlaceDetailSheet({
  place,
  legInfo,
  isFavorite,
  onClose,
  onToggleFavorite,
}: PlaceDetailSheetProps) {
  const facilities = [
    {
      icon: <TreeDeciduous size={13} color="#FF5B19" />,
      label: place.seating.split('+')[0].trim() || 'Cozy seating',
    },
    {
      icon: <Car size={13} color="#FF5B19" />,
      label: /dedicated|compound|gated|paid/i.test(place.parking)
        ? 'Dedicated parking'
        : 'Two-wheeler bay',
    },
    {
      icon: place.categories.includes('cafe') ? (
        <Coffee size={13} color="#FF5B19" />
      ) : (
        <Utensils size={13} color="#FF5B19" />
      ),
      label: place.categories.includes('thakali')
        ? 'Thakali Kitchen'
        : place.categories.includes('newari')
          ? 'Authentic Newari'
          : 'Specialty Coffee',
    },
    {
      icon: <Users size={13} color="#FF5B19" />,
      label: place.categories.includes('family') ? 'Family friendly' : 'Local hangout',
    },
    {
      icon: <Clock size={13} color="#FF5B19" />,
      label: place.openNow === false ? 'Check hours' : 'Open Now',
    },
  ];

  return (
    <section className="detail-sheet" aria-label="Place detail sheet">
      <div className="detail-hero-media">
        <VenueEditorialArt place={place} />

        <div className="detail-hero-actions">
          <button
            type="button"
            className="translucent-round-btn"
            title="Close detail sheet"
            onClick={onClose}
          >
            <ChevronLeft size={18} />
          </button>

          <a
            href={place.googleMapsUri}
            target="_blank"
            rel="noreferrer"
            className="translucent-round-btn"
            title="Open in Google Maps"
          >
            <ArrowUpRight size={17} />
          </a>
        </div>
      </div>

      <div className="detail-scroll">
        {/* Title & Key Meta Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 21,
              fontWeight: 700,
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
            }}
          >
            {place.name}
          </h2>

          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 12.5,
                fontWeight: 700,
              }}
            >
              <Star size={13} fill="#FF5B19" color="#FF5B19" />
              {place.rating?.toFixed(1) ?? '4.5'}
              {place.userRatingCount ? (
                <span style={{ fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  ({place.userRatingCount.toLocaleString()})
                </span>
              ) : null}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', marginTop: 2 }}>
              रु. {place.estimatedCostNpr}/Person
            </div>
          </div>
        </div>

        {/* Sub-meta Strip */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '6px 12px',
            fontSize: 12.5,
            color: 'var(--ink-secondary)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <MapPin size={13} color="#FF5B19" />
            {place.neighborhood}, Kathmandu
          </span>

          {legInfo && (
            <span>
              · {legInfo.distanceKm} km ({legInfo.estimatedMinutes} min)
            </span>
          )}

          <span
            style={{
              padding: '2px 9px',
              borderRadius: 9999,
              fontSize: 11.5,
              fontWeight: 600,
              background:
                place.openNow === false ? 'var(--closed-red-bg)' : 'var(--open-green-bg)',
              color: place.openNow === false ? 'var(--closed-red)' : 'var(--open-green)',
            }}
          >
            {place.openNow === false ? 'Closed' : 'Open'} · {place.openingHoursSummary}
          </span>
        </div>

        {/* About & Local Tip */}
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
            About & Local Tip
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
            {place.localTip} {place.parking}.
            {place.mustOrder.length > 0
              ? ` Must-order: ${place.mustOrder.join(', ')}.`
              : ''}
          </p>
        </div>

        {/* Facilities Chip Grid */}
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>Facilities</div>
          <div className="facility-grid">
            {facilities.map((fac) => (
              <span key={fac.label} className="facility-chip">
                {fac.icon}
                {fac.label}
              </span>
            ))}
          </div>
        </div>

        {/* Bottom Actions */}
        <div
          style={{
            marginTop: 'auto',
            paddingTop: 10,
            borderTop: '1px solid var(--border-hairline)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            className="btn-outline-pill"
            onClick={() => onToggleFavorite(place)}
          >
            <Bookmark
              size={14}
              fill={isFavorite ? '#FF5B19' : 'none'}
              color={isFavorite ? '#FF5B19' : 'currentColor'}
            />
            {isFavorite ? 'Saved' : 'Save spot'}
          </button>

          <a
            href={place.googleMapsUri}
            target="_blank"
            rel="noreferrer"
            className="cta-orange-pill"
            style={{ flex: 1, textDecoration: 'none' }}
          >
            Navigate in Google Maps
            <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </section>
  );
}
