import { useEffect, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type { EnquiryType, Product } from '../types';

interface GrowerEnquiryModalProps {
  open: boolean;
  onClose: () => void;
  introText: string;
  initialProduct?: Product | null;
  whatsappNumber?: string;
}

export function GrowerEnquiryModal({
  open,
  onClose,
  introText,
  initialProduct = null,
  whatsappNumber = '+265984892224',
}: GrowerEnquiryModalProps) {
  const { t, localizeProduct } = useI18n();
  const [type, setType] = useState<EnquiryType>('product_request');
  const [preferredContactMethod, setPreferredContactMethod] = useState<
    'whatsapp' | 'phone' | 'email'
  >('whatsapp');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [produceOrTopic, setProduceOrTopic] = useState('');
  const [requestedQtyText, setRequestedQtyText] = useState('');
  const [preferredTimeframe, setPreferredTimeframe] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submittedWhatsappText, setSubmittedWhatsappText] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSuccess('');
    setSubmittedWhatsappText('');
    if (initialProduct) {
      const loc = localizeProduct(initialProduct);
      setType('product_request');
      setProduceOrTopic(loc.name);
      setMessage(
        initialProduct.availability === 'seasonal' ||
          initialProduct.availability === 'out_of_stock' ||
          initialProduct.stockQuantity === 0
          ? `Hello Triple F, I would like to ask about upcoming availability or special production for ${initialProduct.name}.`
          : `Hello Triple F, I would like to enquire about ordering ${initialProduct.name} (${initialProduct.unit}).`
      );
    } else {
      setType('product_request');
      setProduceOrTopic('');
      setRequestedQtyText('');
      setPreferredTimeframe('');
      setMessage('');
    }
  }, [open, initialProduct, localizeProduct]);

  if (!open) return null;

  const waDigits = (whatsappNumber || '+265984892224').replace(/\D/g, '') || '265984892224';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await api.submitEnquiry({
        type,
        productId: initialProduct?.id,
        productName: initialProduct?.name || produceOrTopic.trim() || undefined,
        preferredContactMethod,
        name,
        phone,
        email,
        location,
        produceOrTopic,
        estimatedVolume: requestedQtyText.trim(),
        requestedQtyText: requestedQtyText.trim() || undefined,
        preferredTimeframe: preferredTimeframe.trim() || undefined,
        message,
      });

      const summary = [
        `Hello Triple F Permaculture!`,
        `Enquiry Ref: ${res.enquiryId}`,
        `Name: ${name.trim()}`,
        `Phone: ${phone.trim()}`,
        produceOrTopic.trim() ? `Product / Topic: ${produceOrTopic.trim()}` : '',
        requestedQtyText.trim() ? `Requested Quantity: ${requestedQtyText.trim()}` : '',
        preferredTimeframe.trim() ? `Preferred Timeframe: ${preferredTimeframe.trim()}` : '',
        location.trim() ? `Location: ${location.trim()}` : '',
        `Message: ${message.trim()}`,
      ]
        .filter(Boolean)
        .join('\n');

      setSubmittedWhatsappText(summary);
      setSuccess(
        `Thank you, ${name}. Your request (${res.enquiryId}) has been saved for our farm team.`
      );
      setRequestedQtyText('');
      setPreferredTimeframe('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grower-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-[#D8E1D3] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D8E1D3] bg-[#F8F7F2]">
          <div>
            <h2 id="grower-modal-title" className="font-display text-xl font-semibold text-[#18291F]">
              {initialProduct ? `${t('card.requestItem')}: ${localizeProduct(initialProduct).name}` : t('enquiry.titleRequest')}
            </h2>
            <p className="text-xs text-[#4D6254]">
              Direct contact with Ueli &amp; the Triple F Permaculture team
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close enquiry modal"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4D6254] hover:bg-[#EEF2EA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-[#EEF2EA] border border-[#D8E1D3] text-xs text-[#18291F] leading-relaxed">
            {initialProduct ? (
              <p>
                Farm production and harvest readiness depend on weather and seasonal schedules. Share your quantity and preferred timeframe below so our team can plan sourcing or let you know.
              </p>
            ) : (
              <p>{introText}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Enquiry Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as EnquiryType)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              >
                <option value="product_request">Product Request / Availability</option>
                <option value="grower_supply">Grower Supply / Collaboration</option>
                <option value="partnership">Bulk Seedlings / Nursery</option>
                <option value="customer_support">General Farm Question</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Preferred Reply Method
              </label>
              <select
                value={preferredContactMethod}
                onChange={(e) =>
                  setPreferredContactMethod(e.target.value as 'whatsapp' | 'phone' | 'email')
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="phone">Phone Call</option>
                <option value="email">Email</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Phone / WhatsApp *
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+265 ..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Area / District
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Area 47, Lilongwe"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                Product or Subject
              </label>
              <input
                type="text"
                value={produceOrTopic}
                onChange={(e) => setProduceOrTopic(e.target.value)}
                placeholder="e.g. Citrus seedlings, Eggs"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                {t('enquiry.qtyLabel')}
              </label>
              <input
                type="text"
                value={requestedQtyText}
                onChange={(e) => setRequestedQtyText(e.target.value)}
                placeholder="e.g. 5 kg or 2 trays"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#18291F] mb-1">
                {t('enquiry.timeframeLabel')}
              </label>
              <input
                type="text"
                value={preferredTimeframe}
                onChange={(e) => setPreferredTimeframe(e.target.value)}
                placeholder="e.g. This Wednesday"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#18291F] mb-1">
              Message *
            </label>
            <textarea
              required
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us what you are looking for..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
            />
          </div>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          {success && (
            <div className="text-xs text-[#045D2B] bg-[#EEF2EA] border border-[#045D2B]/30 rounded-lg px-3.5 py-3 space-y-2.5">
              <p>{success}</p>
              {submittedWhatsappText && (
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(submittedWhatsappText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0A8830] text-white font-medium hover:bg-[#045D2B] transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Continue on WhatsApp</span>
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-lg bg-[#045D2B] text-white text-sm font-medium hover:bg-[#0A8830] disabled:opacity-60 min-h-[44px]"
          >
            {submitting ? '...' : 'Submit Request to Triple F'}
          </button>
        </form>
      </div>
    </div>
  );
}
