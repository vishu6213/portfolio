import '../../styles/QuickButton.scss';

/** Opens the whole portfolio on one page. It appears beside the music button once the visitor is through the gate. */
const QuickButton = ({ onOpen }) => (
    <button type="button" className="quick-button" onClick={onOpen} aria-haspopup="dialog">
        Short on time?
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" /></svg>
        Quick View →
    </button>
);

export default QuickButton;
