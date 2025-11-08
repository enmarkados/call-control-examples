import { BackSpaceBtn } from "../BackSpaceBtn/BackSpaceBtnComponent";
import { Spinner } from "../Spinner/SpinnerComponent";

type TransferComponentProps = {
  onPerformingOperation: boolean;
  onOperation: () => void;
  inputRef: React.Ref<HTMLInputElement>;
  destinationNumber: string;
  setDestinationNumber: (num: string) => void;
  label: string;
};

export const TransferComponent: React.FC<TransferComponentProps> = ({
  onPerformingOperation: performingTransfer,
  onOperation: onTransfer,
  inputRef,
  destinationNumber: transferNumber,
  setDestinationNumber: setTransferNumber,
  label,
}) => {
  return (
    <div className="flex gap-2 items-center justify-center text-sm py-5" style={{ color: 'var(--neu-text)' }}>
      <label htmlFor="tranferField" className="text-sm font-semibold">
        {label}
      </label>
      <input
        id="transferField"
        ref={inputRef}
        className="neu-input text-center h-[34px] w-32"
        value={transferNumber}
        onChange={(e) => setTransferNumber(e.target.value)}
        style={{ color: 'var(--neu-text)' }}
      ></input>
      <BackSpaceBtn
        onClickBS={() =>
          setTransferNumber(
            transferNumber.substring(0, transferNumber.length - 1)
          )
        }
      />
      <button
        disabled={transferNumber.length < 1 || performingTransfer}
        className="neu-button-success p-2 rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
        onClick={() => onTransfer()}
      >
        {performingTransfer ? <Spinner /> : "Proceed"}
      </button>
    </div>
  );
};
