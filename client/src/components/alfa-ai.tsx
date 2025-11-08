import { useQuery } from '@tanstack/react-query';
import { useForm, SubmitHandler } from 'react-hook-form';
import { useState, useEffect } from 'react';
import { Error, ButtonForms } from 'cc-component-lib';
import Instructions from './instructions';
import AppStatus from './app-status';
import OutboundCampaign from './outbound-campaign';
import { APP_TYPE_ALFA_AI, APP_TYPE_CUSTOM_IVR } from '../constants';
import { getStatusFunc, stringifyError } from '../shared';

type Inputs = {
  aiModeOn: boolean;
  aiStreamMode: number;
};

export default function AlfaAI() {
  const { data, refetch } = useQuery({
    queryFn: getStatusFunc(APP_TYPE_ALFA_AI),
    queryKey: ['status', APP_TYPE_ALFA_AI],
  });

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
    watch,
  } = useForm<Inputs>({ defaultValues: { aiStreamMode: 1, aiModeOn: true } });

  const { aiModeOn } = watch();
  useEffect(() => {
    if (data?.aiModeOn !== undefined) {
      setValue('aiModeOn', data.aiModeOn);
    }
    if (data?.aiStreamMode !== undefined) {
      setValue('aiStreamMode', data.aiStreamMode);
    }
  }, [data, setValue]);

  const [serverError, setServerError] = useState<string | undefined>(undefined);

  const onSubmit: SubmitHandler<Inputs> = async (submitData) => {
    setServerError(undefined);
    const formData = new FormData();
    formData.append('aiStreamMode', JSON.stringify(submitData.aiStreamMode));
    formData.append('aiModeOn', JSON.stringify(submitData.aiModeOn));

    try {
      const response = await fetch(`${import.meta.env.VITE_SERVER_BASE}/api/setup/alfa-ai`, {
        method: 'POST',
        body: formData,
      });
      const json = await response.json();
      if (json?.errorCode) {
        setServerError(stringifyError(json));
        return;
      }
      await refetch();
    } catch (err) {
      console.log(err);
    }
  };


  return (
    <section className="flex gap-10 flex-row w-full min-h-screen p-8" style={{ background: 'var(--neu-bg-dark)' }}>
      <div className="flex flex-col gap-5 w-3/5">
        <div className="neu-card p-8">
          <h2 className="text-2xl font-semibold mb-6" style={{ color: 'var(--neu-text)' }}>
            ALFA Sistema IA voz Hyper realistica
          </h2>
          {serverError && <Error message={serverError} />}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="flex items-center gap-4 mb-6">
              <label className="flex items-center cursor-pointer gap-3">
                <span className="font-medium" style={{ color: 'var(--neu-text)' }}>Modo IA Activado:</span>
                <div className="relative">
                  <input
                    type="checkbox"
                    {...register('aiModeOn')}
                    className="sr-only"
                    id="aiModeToggle"
                  />
                  <label
                    htmlFor="aiModeToggle"
                    className={`block w-14 h-8 rounded-full cursor-pointer transition-colors duration-200 ${
                      aiModeOn ? 'bg-purple-600' : 'bg-gray-600'
                    }`}
                  >
                    <span
                      className={`block w-6 h-6 rounded-full bg-white transform transition-transform duration-200 ${
                        aiModeOn ? 'translate-x-8' : 'translate-x-1'
                      } mt-1`}
                    ></span>
                  </label>
                </div>
              </label>
            </div>

            <div className="mb-6">
              <label htmlFor="opts" className="flex items-center cursor-pointer gap-3 mb-2">
                <span className="font-medium" style={{ color: 'var(--neu-text)' }}>Tipo de IA:</span>
                <select
                  id="opts"
                  disabled={!aiModeOn}
                  defaultValue={1}
                  {...register('aiStreamMode')}
                  className="neu-input w-[200px] h-[40px] px-3 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ color: 'var(--neu-text)' }}
                >
                  <option value={1}>AI Chat</option>
                  <option value={0}>Echo</option>
                </select>
              </label>
            </div>

            <ButtonForms
              type="submit"
              disabled={isSubmitting}
              isLoading={isSubmitting}
              label="Cargar Configuración"
            />
          </form>
          {data?.wavSource && <OutboundCampaign appType={APP_TYPE_CUSTOM_IVR} />}
        </div>
      </div>
      <div className="flex gap-10 flex-col w-2/5">
        <div className="neu-card p-6">
          <Instructions appType="alfa-ai">
            <p className="leading-relaxed" style={{ color: 'var(--neu-text)' }}>
              Este sistema implementa funcionalidades de IA de voz hiperrealista utilizando Deepgram
              para reconocimiento y síntesis de voz, y OpenAI GPT-4.1-mini para procesamiento de
              lenguaje natural.
            </p>
            <p className="pt-4 leading-relaxed" style={{ color: 'var(--neu-text)' }}>
              <span className="font-semibold" style={{ color: 'var(--vozenter-cta-red)' }}>Modo AI Chat:</span> Utiliza OpenAI para
              generar respuestas inteligentes basadas en el contexto de la conversación.
            </p>
            <p className="pt-2 leading-relaxed" style={{ color: 'var(--neu-text)' }}>
              <span className="font-semibold" style={{ color: 'var(--vozenter-cta-red)' }}>Modo Echo:</span> Repite exactamente lo
              que el usuario dice, útil para pruebas y demostraciones.
            </p>
            <p className="pt-2 leading-relaxed" style={{ color: 'var(--neu-text)' }}>
              <span className="font-semibold" style={{ color: 'var(--vozenter-cta-red)' }}>Voz:</span> Utiliza la voz Nestor de
              Deepgram NOVA-2 para una experiencia de voz hiperrealista.
            </p>
          </Instructions>
        </div>
        <AppStatus appType={APP_TYPE_ALFA_AI} />
      </div>
    </section>
  );
}

