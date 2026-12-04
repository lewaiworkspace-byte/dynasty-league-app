'use client';

import { useState } from 'react';
import OfferForm from '../../../../components/OfferForm';

// The offer sheet's client half: the one offer form, and what the owner sees
// once it is submitted. Cancel and Done close the pop-up sheet when the page is
// in one (SheetHost refreshes the page behind on close), and go back to the
// Players screen when it is opened on its own. The ClaimSheet pattern.

function inSheet() {
  try {
    return window.name === 'edfl-sheet' && window.parent !== window;
  } catch (e) {
    return false;
  }
}

function closeOrBack() {
  if (inSheet()) {
    window.parent.postMessage({ edflSheet: 'close' }, window.location.origin);
  } else if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.href = '/players';
  }
}

export default function OfferSheet(props) {
  const [done, setDone] = useState(null);

  if (done) {
    return (
      <div className="mpc-box">
        <p className="form-notice">{done}</p>
        <div className="mk-oc-foot">
          <a className="btn btn-secondary" href="/free-agency" data-sheet="off" target="_top">
            Open windows
          </a>
          <button type="button" className="btn kit-cta" onClick={closeOrBack}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <OfferForm
      season={props.season}
      player={props.player}
      poach={props.poach}
      weightRows={props.weightRows}
      wireLive={props.wireLive}
      signsInstantly={props.signsInstantly}
      firstOfferUntil={props.firstOfferUntil}
      taxiReturning={props.taxiReturning}
      taxiRoom={props.taxiRoom}
      standing={props.standing}
      window={props.window}
      onCancel={closeOrBack}
      onDone={function (m) { setDone(m); }}
    />
  );
}
