import Facts from './Facts'

import { Bars } from 'react-loader-spinner'

const LoadingScreen = ({
    responseStream = '',
    message = 'Generating Quiz...',
    topicLabel = '',
}) => {
    return (
        <>
            <div className="text-white/10 text-xs text-justify">
                <div className="fixed">{responseStream}</div>
                <div className="fixed bottom-0 rotate-180 left-0">
                    {responseStream}
                </div>
                <div className="fixed bottom-0 right-0 reverse-text">
                    {responseStream}
                </div>
                <div className="fixed bottom-0 left-0 reverse-text rotate-180">
                    {responseStream}
                </div>
            </div>
            <div className="min-h-screen grid place-items-center px-4">
                <div className="w-full max-w-3xl flex flex-col items-center">
                    <div className="flex items-center justify-center gap-3 sm:gap-4">
                        <Bars width="60" height="60" color="#6ee7b7" />
                        <div className="text-emerald-300 uppercase text-xl sm:text-3xl md:text-4xl font-bold text-center translate-y-2">
                            <p className="animate-pulse">{message}</p>
                            {topicLabel && (
                                <p className="mt-1 text-xs sm:text-sm font-medium normal-case text-emerald-200/80">
                                    Topic: {topicLabel}
                                </p>
                            )}
                            <p className="mt-1 text-xs text-emerald-300/40">
                                (can take around 20-30 seconds)
                            </p>
                        </div>
                        <Bars width="60" height="60" color="#6ee7b7" />
                    </div>
                    <div className="mt-8">
                        <Facts />
                    </div>
                </div>
            </div>
        </>
    )
}
export default LoadingScreen
