import { Spinner } from "../Spinner/SpinnerComponent";

type BtnFormProps = {
  type: "button" | "submit";
  disabled: boolean;
  label: string;
  isLoading: boolean;
  onBtnClick?: (...args: any[]) => void;
};

export const ButtonForms: React.FC<BtnFormProps> = ({
  type,
  disabled,
  label,
  isLoading,
  onBtnClick,
}: BtnFormProps) => {
  return (
    <button
      disabled={disabled}
      onClick={onBtnClick}
      type={type}
      className="neu-button flex justify-center items-center w-[150px] h-[45px]"
    >
      {isLoading ? <Spinner /> : label}
    </button>
  );
};
