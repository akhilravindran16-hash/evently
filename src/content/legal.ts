/**
 * Draft legal copy. These are starting points written for the product as built.
 * They are NOT legal advice and must be reviewed by a qualified solicitor in
 * Ireland and the UK before live transactions are accepted.
 */
export interface LegalDoc { title: string; summary: string; updated: string; sections: { heading: string; body: string[] }[] }

const company = "TIVIO.ie (operator details to be completed: registered name, company number, registered address)";

export const legalDocs: Record<string, LegalDoc> = {
  terms: {
    title: "Terms of use",
    summary: "The rules for using TIVIO.ie to discover events and buy tickets.",
    updated: "2026-12-12",
    sections: [
      { heading: "Who we are", body: [`TIVIO.ie is operated by ${company}. TIVIO.ie is a marketplace: events are organised by independent organisers, who are responsible for their events. We sell tickets on their behalf.`] },
      { heading: "Your account", body: ["You need an account to buy tickets. Keep your sign-in email secure. You must be at least 16, and some events set a higher age limit that may be checked at the door."] },
      { heading: "Buying tickets", body: ["The price you see at checkout, including any booking fee, is the price you pay. Your booking is confirmed only when our payment provider confirms the payment, and your tickets then appear in My tickets.", "Tickets are held for a short time while you check out. If payment is not completed in time, the hold is released."] },
      { heading: "Using tickets", body: ["Each ticket has a unique QR code that can be scanned once. Don't share screenshots of your QR code. If you transfer a ticket, the old code stops working and the recipient gets a new one.", "Resale above face value is not permitted through TIVIO.ie, and organisers may refuse entry to tickets bought from unofficial sources."] },
      { heading: "Changes and cancellations", body: ["If an event is cancelled, you are refunded automatically, including booking fees. If an event is moved or materially changed, we'll tell you and you can request a refund under the organiser's policy or as required by law.", "Other refunds follow the refund policy shown on the event page. See our refund policy for details."] },
      { heading: "Acceptable use", body: ["Don't misuse the service: no automated buying, fraud, chargebacks made in bad faith, or attempts to interfere with the platform."] },
      { heading: "Liability", body: ["The organiser is responsible for the event itself. Nothing in these terms limits your statutory rights as a consumer."] },
      { heading: "Contact", body: ["Questions about a booking: reply to your confirmation email or use Help & refunds in your profile."] },
    ],
  },
  privacy: {
    title: "Privacy policy",
    summary: "What personal data we collect, why, and the choices you have.",
    updated: "2026-12-12",
    sections: [
      { heading: "Controller", body: [`The data controller is ${company}. For events, the organiser receives attendee details needed to run the event and is a separate controller for that data.`] },
      { heading: "What we collect", body: ["Account details (name, email, phone if given), bookings and tickets, check-in records, the events you save, and preferences such as your city.", "Card details are collected and processed by our payment provider, Stripe. We never see or store your full card number."] },
      { heading: "Why we use it", body: ["To provide tickets and the service (contract), to prevent fraud and keep financial records (legal obligation and legitimate interests), and to send marketing only where you have opted in (consent)."] },
      { heading: "Sharing", body: ["With the organiser of an event you book, with Stripe for payments, with our email provider for transactional emails, and with our hosting and database providers. We do not sell personal data."] },
      { heading: "Retention", body: ["We keep booking and payment records for as long as tax and accounting law requires. When you delete your account, your profile is removed and remaining financial records are anonymised."] },
      { heading: "Your rights", body: ["You can access, correct, export and delete your data from Profile, then Settings. You can also object to processing or complain to the Data Protection Commission (Ireland) or the ICO (UK)."] },
      { heading: "Cookies", body: ["We use strictly necessary cookies to keep you signed in and secure checkout. We do not use advertising cookies."] },
    ],
  },
  refunds: {
    title: "Refund policy",
    summary: "When you can get your money back, and how.",
    updated: "2026-12-12",
    sections: [
      { heading: "Cancelled events", body: ["If an organiser cancels an event, every booking is refunded in full, including booking fees, to the original payment method."] },
      { heading: "Organiser refund policies", body: ["Each event shows its refund policy before you buy: no refunds, up to 7 days before, up to 24 hours before, or any time before the event starts. Where refunds are allowed, request one from the ticket in My tickets."] },
      { heading: "Booking fees", body: ["Booking fees are refunded when an event is cancelled. For other refunds, whether the fee is returned is shown on the event and in your refund confirmation."] },
      { heading: "Timing", body: ["Refunds are sent as soon as they are approved. Your bank usually shows them within 5 to 10 working days."] },
      { heading: "Statutory rights", body: ["Tickets for leisure events on a specific date are exempt from the 14-day cancellation right under EU and UK consumer law. This does not affect your other rights."] },
    ],
  },
  "organiser-terms": {
    title: "Organiser terms",
    summary: "The agreement between TIVIO.ie and organisers who sell tickets.",
    updated: "2026-12-12",
    sections: [
      { heading: "Selling with TIVIO.ie", body: ["You appoint TIVIO.ie to sell tickets for your events as your agent. Payments are processed by Stripe and paid out to your connected Stripe account. TIVIO.ie does not hold your ticket revenue in its own bank account."] },
      { heading: "Your responsibilities", body: ["List events accurately, hold the rights and licences you need, run the event as described, honour the refund policy you choose, and handle any taxes due on your sales."] },
      { heading: "Fees", body: ["Platform fees are shown on the pricing page and in your dashboard. The fee that applies is fixed at the time each booking is made. Plan subscriptions are billed monthly and can be cancelled any time."] },
      { heading: "Refunds and disputes", body: ["If you cancel an event, all buyers are refunded. Refunds and chargebacks are deducted from your balance. TIVIO.ie may recover amounts you owe from future payouts."] },
      { heading: "Verification", body: ["We and Stripe must verify your identity and business before you can sell paid tickets. We may suspend selling while a review is open."] },
      { heading: "Data", body: ["Attendee data you receive may be used only to run and communicate about your event, and for marketing only where the attendee opted in. You are a controller for that data."] },
    ],
  },
};
